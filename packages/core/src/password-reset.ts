import type { DbOrTx } from "@memcard/db";
import { authVerifications } from "@memcard/db/schema";
import { and, count, eq, gt, like } from "drizzle-orm";

/**
 * How many reset links an account may have outstanding at once. Each link
 * lives an hour, so this caps reset emails to one address at three an hour,
 * however often someone asks: no flooding a player's inbox, and no spending
 * the email provider's daily quota through one account.
 */
export const MAX_ACTIVE_RESET_LINKS = 3;

/**
 * Reset emails the whole site sends in a day, kept under the email
 * provider's free quota (Brevo: 300) so other emails still go out even if
 * someone requests resets for many accounts.
 */
export const MAX_RESET_EMAILS_PER_DAY = 250;

const resetLinks = like(authVerifications.identifier, "reset-password:%");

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

/** Reset links created site-wide in the last 24 hours (used links are deleted, so this undercounts a little). */
export async function countResetLinksToday(db: DbOrTx, now = new Date()) {
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const [row] = await db
    .select({ n: count() })
    .from(authVerifications)
    .where(and(resetLinks, gt(authVerifications.createdAt, dayAgo)));
  return row?.n ?? 0;
}

/**
 * Whether to email the link Better Auth just created. Both counts include it,
 * so the fourth request within the hour is the first one not sent.
 */
export async function mayEmailResetLink(db: DbOrTx, userId: string, now = new Date()) {
  const [forAccount, today] = await Promise.all([
    countActiveResetLinks(db, userId, now),
    countResetLinksToday(db, now),
  ]);
  return forAccount <= MAX_ACTIVE_RESET_LINKS && today <= MAX_RESET_EMAILS_PER_DAY;
}

/**
 * After a successful reset, every other link for the account stops working
 * too (Better Auth only deletes the one that was used).
 */
export async function clearResetLinks(db: DbOrTx, userId: string) {
  await db.delete(authVerifications).where(and(resetLinks, eq(authVerifications.value, userId)));
}
