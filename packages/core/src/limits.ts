import type { DbOrTx } from "@memcard/db";
import { authVerifications } from "@memcard/db/schema";
import { inArray, sql } from "drizzle-orm";
import { CoreError } from "./errors.ts";

/**
 * Hourly limits on what one account can write, so a script with a stolen or
 * throwaway session can't flood the site. They're far above what anyone
 * does by hand: a busy evening of logging is a few dozen saves.
 *
 * Each account has one counter per action, kept next to Better Auth's own
 * tokens (`auth_verifications`, id `rate:<action>:<user>`), counting every
 * attempt in the current hour. A counter rather than counting the rows
 * written: likes, follows and blocks can be undone and edits leave no new
 * row, so counting rows would let undo-redo loops through. One upsert per
 * write, safe under parallel requests. Comments and community posts keep
 * their own limits, counted from their rows (comments.ts, community.ts).
 */
export const HOURLY_LIMITS = {
  /** Logging and editing saves (reviews included) and play sessions. Deleting isn't limited. */
  save: 200,
  /** Want to play / playing / shelved statuses. */
  status: 300,
  /** Ratings given one after another (to-rate.ts), a few seconds each. */
  rate: 800,
  like: 300,
  /** Following and unfollowing players. */
  follow: 200,
  /** Creating, editing and filling shelves (removing, reordering and deleting aren't limited). */
  shelf: 500,
  /** Following, bookmarking and marking community discussions helpful. */
  community: 300,
  /** Recommending a game, to several people at once or one. */
  recommend: 30,
  /** Reports of reviews, comments, shelves, profiles and community posts. */
  report: 30,
  /** Blocking (unblocking isn't limited: the block count already stops loops). */
  block: 60,
  /** Profile changes: name, handle, bio, pinned games, picture. */
  profile: 60,
  /** Picture uploads. */
  upload: 20,
  /** Turning on notifications in a browser: each time sends one to try it. */
  push: 20,
  /** Confirmed imports (each one may add hundreds of games). */
  import: 20,
  /** Syncing a connected account by hand, connecting one, and looking for sales right now. */
  sync: 30,
  /** Verification emails, the one sent at sign-up included. */
  "verify-email": 3,
  /** Assistants registering to connect: per network address, there's no account yet. */
  "register-app": 100,
  /** Filling in the form of a new account that comes from Steam: per Steam account, for the same reason. */
  "steam-sign-up": 20,
} as const;

export type LimitedAction = keyof typeof HOURLY_LIMITS;

const HOUR_SECONDS = 60 * 60;

const counterId = (action: LimitedAction, userId: string) => `rate:${action}:${userId}`;

/** True when this is a rate-limit error; the web turns it into a friendly message. */
export const isRateLimited = (error: unknown) =>
  error instanceof CoreError && error.code === "rate_limited";

/**
 * Counts one `action` for the account and throws a `rate_limited` CoreError
 * when it's over the hourly limit. The hour starts at the first counted
 * action; refused attempts count too, so hammering doesn't get through
 * sooner but doesn't push the hour back either.
 */
export async function assertWithinLimit(
  db: DbOrTx,
  userId: string,
  action: LimitedAction,
  now = new Date(),
) {
  const id = counterId(action, userId);
  const at = sql`${now.toISOString()}::timestamptz`;
  const resetsAt = sql`${new Date(now.getTime() + HOUR_SECONDS * 1000).toISOString()}::timestamptz`;
  // A counter whose hour is over starts again at 1.
  const [row] = await db.execute<{ value: string }>(sql`
    insert into ${authVerifications} (id, identifier, value, expires_at, created_at, updated_at)
    values (${id}, ${id}, '1', ${resetsAt}, ${at}, ${at})
    on conflict (id) do update set
      value = case when ${authVerifications.expiresAt} <= ${at} then '1'
                   else (${authVerifications.value}::int + 1)::text end,
      expires_at = case when ${authVerifications.expiresAt} <= ${at} then ${resetsAt}
                        else ${authVerifications.expiresAt} end,
      updated_at = ${at}
    returning value`);
  const used = Number(row?.value ?? 0);
  if (used > HOURLY_LIMITS[action])
    throw new CoreError(
      "rate_limited",
      "That's a lot in one hour. Take a break and try again later.",
    );
}

const SENT_AGAIN_MS = 5 * 60_000;

/**
 * Since when the very same thing from the same player is the one we have already: they sent it,
 * the connection went before our answer came, and they sent it again. Assistants do that too.
 */
export const sentAgainSince = () => new Date(Date.now() - SENT_AGAIN_MS);

/** Removes an account's counters (when the account is deleted). */
export async function clearLimits(db: DbOrTx, userId: string) {
  const ids = (Object.keys(HOURLY_LIMITS) as LimitedAction[]).map((a) => counterId(a, userId));
  await db.delete(authVerifications).where(inArray(authVerifications.id, ids));
}
