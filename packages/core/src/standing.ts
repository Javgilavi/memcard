import type { DbOrTx } from "@memcard/db";
import { authVerifications } from "@memcard/db/schema";
import { and, eq, gt } from "drizzle-orm";
import { needsEmailVerification } from "./email-verification.ts";
import { CoreError } from "./errors.ts";

/**
 * What an account may do right now. Everything that reaches other people asks here first: writing
 * something public needs a verified address and an account that isn't suspended, and liking or
 * following needs the second. The private diary asks nothing.
 *
 * A suspension leaves a mark next to the email one (`suspended:<user>` among Better Auth's tokens,
 * gone when it's over), written with its row in `user_suspensions` (suspensions.ts). Writes read the
 * mark: previews share the production database without its newest tables, and saving a playthrough
 * there must keep working.
 */
const markId = (userId: string) => `suspended:${userId}`;
/** For a suspension that lasts until a moderator lifts it. */
const NEVER = new Date("9999-12-31T00:00:00Z");

/** Marks an account suspended until then, or until the mark is cleared. */
export async function markSuspended(db: DbOrTx, userId: string, until: Date | null) {
  const id = markId(userId);
  const expiresAt = until ?? NEVER;
  await db
    .insert(authVerifications)
    .values({ id, identifier: id, value: userId, expiresAt })
    .onConflictDoUpdate({ target: authVerifications.id, set: { expiresAt } });
}

/** The suspension was lifted (or the account is deleted). */
export async function clearSuspensionMark(db: DbOrTx, userId: string) {
  await db.delete(authVerifications).where(eq(authVerifications.id, markId(userId)));
}

async function isSuspended(db: DbOrTx, userId: string, now = new Date()) {
  const [mark] = await db
    .select({ id: authVerifications.id })
    .from(authVerifications)
    .where(and(eq(authVerifications.id, markId(userId)), gt(authVerifications.expiresAt, now)));
  return Boolean(mark);
}

/** Whether what the account writes can be public now: it isn't suspended, and its address is verified. */
export const canPostPublicly = async (db: DbOrTx, userId: string) =>
  !(await isSuspended(db, userId)) && !(await needsEmailVerification(db, userId));

/** Refuses what reaches other people from a suspended account. */
export async function assertNotSuspended(db: DbOrTx, userId: string, now = new Date()) {
  if (await isSuspended(db, userId, now))
    throw new CoreError(
      "suspended",
      "Your account is suspended: your diary still works, but you can't write in public, like or follow for now. Your notifications say why.",
    );
}

/** Refuses public writing from an account that's suspended or hasn't verified its address yet. */
export async function assertCanPostPublicly(db: DbOrTx, userId: string) {
  await assertNotSuspended(db, userId);
  if (await needsEmailVerification(db, userId))
    throw new CoreError(
      "unverified",
      "Verify your email address first: follow the link we sent you, then try again.",
    );
}
