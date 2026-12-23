import { createHmac, timingSafeEqual } from "node:crypto";
import type { DbOrTx } from "@memcard/db";
import {
  emailDigests,
  follows,
  games,
  libraryEntries,
  reviews,
  saves,
  users,
} from "@memcard/db/schema";
import { and, count, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { notBlockedWith } from "./blocks.ts";
import { needsEmailVerification } from "./email-verification.ts";
import { summarizeUnread, type UnreadSummary } from "./notifications.ts";
import { parse } from "./validation.ts";

/**
 * The weekly email: unread notifications of the week and what the people a
 * player follows played, finished and reviewed. Opt-in (GDPR), off by default.
 * A scheduled run sends each subscriber at most one a week, skips anyone with
 * nothing to say, and stops at a daily cap (the email provider's free plan),
 * leaving the rest for the next run.
 */

const DAY = 24 * 60 * 60 * 1000;
/** Rows of friends' activity in one email; the rest is a count. */
export const DIGEST_ACTIVITY_LIMIT = 8;

export async function getDigestPreference(db: DbOrTx, userId: string) {
  const [row] = await db
    .select({ weekly: emailDigests.weekly })
    .from(emailDigests)
    .where(eq(emailDigests.userId, userId));
  return row?.weekly ?? false;
}

export async function setDigestPreference(db: DbOrTx, userId: string, weekly: boolean) {
  const on = parse(z.boolean(), weekly);
  await db
    .insert(emailDigests)
    .values({ userId, weekly: on })
    .onConflictDoUpdate({
      target: emailDigests.userId,
      set: { weekly: on, updatedAt: new Date() },
    });
}

// ---------------------------------------------------------------------------
// Unsubscribe links: the user id and an HMAC of it, so a link works without
// signing in and can't be made for anyone else. They don't expire: an old
// email's link must still work.

const mac = (secret: string, userId: string) =>
  createHmac("sha256", secret).update(`digest-unsubscribe:${userId}`).digest();

export function digestUnsubscribeToken(secret: string, userId: string) {
  return `${Buffer.from(userId).toString("base64url")}.${mac(secret, userId).toString("base64url")}`;
}

/** The user a token was made for, or null when it's malformed or forged. */
export function readDigestUnsubscribeToken(
  /** The one in use, and older ones: links in emails already sent must keep working. */
  secrets: string | readonly string[],
  token: string,
): string | null {
  const [id, signature, extra] = token.split(".");
  if (!id || !signature || extra !== undefined) return null;
  const userId = Buffer.from(id, "base64url").toString();
  const given = Buffer.from(signature, "base64url");
  const valid = (typeof secrets === "string" ? [secrets] : secrets).some((secret) => {
    const expected = mac(secret, userId);
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  return valid ? userId : null;
}

/**
 * Turns the weekly email off (or back on) from an email's link. Returns false
 * when the token isn't valid or its account is gone.
 */
export async function setDigestPreferenceByToken(
  db: DbOrTx,
  secrets: string | readonly string[],
  token: string,
  weekly: boolean,
) {
  const userId = readDigestUnsubscribeToken(secrets, token);
  if (!userId) return false;
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId));
  if (!user) return false;
  await setDigestPreference(db, userId, weekly);
  return true;
}

// ---------------------------------------------------------------------------
// What the email says.

export interface DigestActivity {
  saveId: string;
  /** Reviewed beats finished beats played: one line per save. */
  kind: "reviewed" | "finished" | "played";
  rating: number | null;
  author: { handle: string; name: string };
  game: { title: string; slug: string };
}

export interface WeeklyDigest {
  unread: UnreadSummary;
  unreadTotal: number;
  activity: DigestActivity[];
  /** All of the week's activity, of which `activity` is the newest. */
  activityTotal: number;
}

/**
 * The week's saves by people the player follows, the way the feed shows them:
 * nothing imported, nobody blocked either way, no review moderators hid.
 */
async function friendsActivity(db: DbOrTx, userId: string, since: Date) {
  const where = and(
    eq(follows.followerId, userId),
    gte(saves.createdAt, since),
    isNull(saves.importedAt),
    notBlockedWith(userId, saves.userId),
  );
  const [rows, [total]] = await Promise.all([
    db
      .select({
        saveId: saves.id,
        finishedOn: saves.finishedOn,
        rating: saves.rating,
        author: { handle: users.handle, name: users.name },
        game: { title: games.title, slug: games.slug },
        review: reviews.saveId,
        status: libraryEntries.status,
      })
      .from(follows)
      .innerJoin(saves, eq(saves.userId, follows.followedId))
      .innerJoin(users, eq(users.id, saves.userId))
      .innerJoin(games, eq(games.id, saves.gameId))
      .leftJoin(reviews, and(eq(reviews.saveId, saves.id), eq(reviews.isHidden, false)))
      .leftJoin(
        libraryEntries,
        and(eq(libraryEntries.userId, saves.userId), eq(libraryEntries.gameId, saves.gameId)),
      )
      .where(where)
      .orderBy(desc(saves.createdAt))
      .limit(DIGEST_ACTIVITY_LIMIT),
    db
      .select({ n: count() })
      .from(follows)
      .innerJoin(saves, eq(saves.userId, follows.followedId))
      .where(where),
  ]);
  const activity: DigestActivity[] = rows.map((row) => ({
    saveId: row.saveId,
    kind: row.review
      ? "reviewed"
      : row.finishedOn || row.status === "finished"
        ? "finished"
        : "played",
    rating: row.rating,
    author: row.author,
    game: row.game,
  }));
  return { activity, activityTotal: total?.n ?? 0 };
}

/** A player's digest for everything since `since`, or null when there's nothing to say. */
export async function buildWeeklyDigest(
  db: DbOrTx,
  userId: string,
  options: { since: Date; community: boolean },
): Promise<WeeklyDigest | null> {
  const [unread, friends] = await Promise.all([
    summarizeUnread(db, userId, options),
    friendsActivity(db, userId, options.since),
  ]);
  const unreadTotal = Object.values(unread).reduce((sum, n) => sum + n, 0);
  if (unreadTotal === 0 && friends.activityTotal === 0) return null;
  return { unread, unreadTotal, ...friends };
}

// ---------------------------------------------------------------------------
// Sending.

export interface DigestRecipient {
  userId: string;
  email: string;
  handle: string;
}

export interface DigestRunResult {
  sent: number;
  /** Subscribers with nothing to say this week. */
  skipped: number;
  failed: number;
  /** Subscribers still due this week, left for the next run (the daily cap, or a failure). */
  due: number;
}

/** Monday 00:00 UTC of the week `now` falls in. */
export function digestWeekStart(now: Date) {
  const day = (now.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - day));
}

/** Midnight UTC of `now`'s day: the email providers' daily quotas reset then. */
const utcDayStart = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/**
 * Takes one of the day's sends for a player, marking them sent before the email goes out.
 * One run at a time counts (an advisory lock), so overlapping runs can't pass the cap together.
 * "unsubscribed": they turned the email off since being claimed.
 */
async function reserveSend(
  db: DbOrTx,
  userId: string,
  options: { now: Date; dailyLimit: number },
): Promise<"ok" | "cap" | "unsubscribed"> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('email-digest-daily-cap'))`);
    const [today] = await tx
      .select({ n: count() })
      .from(emailDigests)
      .where(gte(emailDigests.sentAt, utcDayStart(options.now)));
    if ((today?.n ?? 0) >= options.dailyLimit) return "cap";
    const reserved = await tx
      .update(emailDigests)
      .set({ sentAt: options.now })
      .where(and(eq(emailDigests.userId, userId), eq(emailDigests.weekly, true)))
      .returning({ userId: emailDigests.userId });
    return reserved.length ? "ok" : "unsubscribed";
  });
}

type Claim = { user_id: string; previous: Date | string | null; sent_at: Date | string | null };
const asDate = (value: Date | string | null) => (value ? new Date(value) : null);

/** Hands claims back untouched, so the next run picks those players up again. */
async function releaseClaims(db: DbOrTx, claims: Claim[]) {
  for (const claim of claims)
    await db
      .update(emailDigests)
      .set({ checkedAt: asDate(claim.previous), sentAt: asDate(claim.sent_at) })
      .where(eq(emailDigests.userId, claim.user_id));
}

/**
 * Sends this week's digests, at most `dailyLimit` a day (UTC, like the
 * providers' quotas). Each subscriber is claimed (checked_at) before anything
 * is sent, so two runs at once, or a second run the same week, never email
 * anyone twice. Six days must pass between two emails to the same player,
 * even across a week boundary (someone carried over to Sunday isn't emailed
 * again on Monday). When the cap is reached or a send fails (the provider is
 * likely down or over its limit), the run stops and every claim it hasn't
 * used is given back for the next run.
 */
export async function sendWeeklyDigests(
  db: DbOrTx,
  options: {
    send: (recipient: DigestRecipient, digest: WeeklyDigest) => Promise<void>;
    dailyLimit: number;
    community: boolean;
    now?: Date;
    batchSize?: number;
    /**
     * Stop after this time (ms since epoch), to finish inside a request's limit.
     * Claims not reached yet are given back, so those players get it on the next run.
     */
    deadline?: number;
  },
): Promise<DigestRunResult> {
  const now = options.now ?? new Date();
  const weekStart = digestWeekStart(now).toISOString();
  const recentlySent = new Date(now.getTime() - 6 * DAY).toISOString();
  const weekAgo = new Date(now.getTime() - 7 * DAY);
  const dueRows = sql`weekly
    and (checked_at is null or checked_at < ${weekStart})
    and (sent_at is null or sent_at < ${recentlySent})`;
  const result: DigestRunResult = { sent: 0, skipped: 0, failed: 0, due: 0 };
  let stopped = false;

  while (!stopped) {
    if (options.deadline !== undefined && Date.now() > options.deadline) break;
    // A first look at the cap, to size the batch; reserveSend has the last word.
    const [today] = await db
      .select({ n: count() })
      .from(emailDigests)
      .where(gte(emailDigests.sentAt, utcDayStart(now)));
    const allowance = options.dailyLimit - (today?.n ?? 0);
    if (allowance <= 0) break;
    // Claimed in one statement; rows another run holds are skipped, not waited on.
    const claimed = await db.execute<Claim>(sql`
      with due as (
        select user_id, checked_at from ${emailDigests}
        where ${dueRows}
        order by checked_at nulls first, user_id
        limit ${Math.min(options.batchSize ?? 25, allowance)}
        for update skip locked
      )
      update ${emailDigests} d set checked_at = ${now.toISOString()}
      from due where d.user_id = due.user_id
      returning d.user_id, due.checked_at as previous, d.sent_at`);
    if (claimed.length === 0) break;

    const people = await db
      .select({ userId: users.id, email: users.email, handle: users.handle })
      .from(users)
      .where(
        inArray(
          users.id,
          claimed.map((row) => row.user_id),
        ),
      );
    for (const [index, row] of claimed.entries()) {
      if (options.deadline !== undefined && Date.now() > options.deadline) {
        await releaseClaims(db, claimed.slice(index));
        stopped = true;
        break;
      }
      const person = people.find((p) => p.userId === row.user_id);
      if (!person) continue;
      // Only to confirmed addresses: anyone can sign up with someone else's.
      if (await needsEmailVerification(db, person.userId)) {
        result.skipped += 1;
        continue;
      }
      // Nothing from before the last email, even when it went out less than a week ago.
      const lastSent = asDate(row.sent_at);
      const since = lastSent && lastSent > weekAgo ? lastSent : weekAgo;
      const digest = await buildWeeklyDigest(db, person.userId, {
        since,
        community: options.community,
      });
      if (!digest) {
        result.skipped += 1;
        continue;
      }
      const reserved = await reserveSend(db, person.userId, {
        now,
        dailyLimit: options.dailyLimit,
      });
      if (reserved === "unsubscribed") continue;
      if (reserved === "cap") {
        await releaseClaims(db, claimed.slice(index));
        stopped = true;
        break;
      }
      try {
        await options.send(person, digest);
        result.sent += 1;
      } catch {
        result.failed += 1;
        await releaseClaims(db, claimed.slice(index));
        stopped = true;
        break;
      }
    }
  }

  const [due] = await db.select({ n: count() }).from(emailDigests).where(dueRows);
  result.due = due?.n ?? 0;
  return result;
}
