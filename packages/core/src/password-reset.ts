import { randomUUID } from "node:crypto";
import type { DbOrTx } from "@memcard/db";
import { authVerifications } from "@memcard/db/schema";
import { and, count, eq, gt, like, lt } from "drizzle-orm";

/**
 * Limits on password-reset emails. They count emails actually sent, each
 * recorded as a `reset-email-sent:` row next to Better Auth's own tokens, so
 * requests that send nothing can't use the limits up:
 * - an account gets at most three an hour: no flooding a player's inbox (and
 *   the three that do arrive are working links, so the owner isn't locked out);
 * - the site sends at most 250 a day, under the provider's free 300.
 * The forms call Better Auth directly, which skips its own per-IP limiter.
 */
export const MAX_RESET_EMAILS_PER_ACCOUNT_HOUR = 3;
export const MAX_RESET_EMAILS_PER_DAY = 250;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const SENT = "reset-email-sent:";
const sentMarks = like(authVerifications.identifier, `${SENT}%`);
const resetLinks = like(authVerifications.identifier, "reset-password:%");

export type ResetEmailVerdict = "send" | "account-limit" | "site-limit";

/**
 * Reserves one reset email for an account, or says which limit stops it.
 * The reservation is written before counting, so requests that race can only
 * send fewer emails than the limits, never more.
 */
export async function reserveResetEmail(
  db: DbOrTx,
  userId: string,
  now = new Date(),
): Promise<ResetEmailVerdict> {
  const id = randomUUID();
  await db.delete(authVerifications).where(and(sentMarks, lt(authVerifications.expiresAt, now)));
  await db.insert(authVerifications).values({
    id,
    identifier: `${SENT}${id}`,
    value: userId,
    expiresAt: new Date(now.getTime() + DAY),
    createdAt: now,
    updatedAt: now,
  });
  const [[account], [site]] = await Promise.all([
    db
      .select({ n: count() })
      .from(authVerifications)
      .where(
        and(
          sentMarks,
          eq(authVerifications.value, userId),
          gt(authVerifications.createdAt, new Date(now.getTime() - HOUR)),
        ),
      ),
    db
      .select({ n: count() })
      .from(authVerifications)
      .where(and(sentMarks, gt(authVerifications.createdAt, new Date(now.getTime() - DAY)))),
  ]);
  const verdict: ResetEmailVerdict =
    (account?.n ?? 0) > MAX_RESET_EMAILS_PER_ACCOUNT_HOUR
      ? "account-limit"
      : (site?.n ?? 0) > MAX_RESET_EMAILS_PER_DAY
        ? "site-limit"
        : "send";
  if (verdict !== "send") await db.delete(authVerifications).where(eq(authVerifications.id, id));
  return verdict;
}

/** Removes a reset link that won't be emailed, so no unsent token lingers. */
export async function discardResetLink(db: DbOrTx, token: string) {
  await db
    .delete(authVerifications)
    .where(eq(authVerifications.identifier, `reset-password:${token}`));
}

/** Unexpired reset links for an account (Better Auth stores them as `reset-password:<token>` → user id). */
export async function countActiveResetLinks(db: DbOrTx, userId: string, now = new Date()) {
  const [row] = await db
    .select({ n: count() })
    .from(authVerifications)
    .where(
      and(resetLinks, eq(authVerifications.value, userId), gt(authVerifications.expiresAt, now)),
    );
  return row?.n ?? 0;
}

/**
 * After a successful reset, every other link for the account stops working
 * too (Better Auth only deletes the one that was used). The sent-email
 * records stay, so the limits still hold.
 */
export async function clearResetLinks(db: DbOrTx, userId: string) {
  await db.delete(authVerifications).where(and(resetLinks, eq(authVerifications.value, userId)));
}
