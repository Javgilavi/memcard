import type { DbOrTx } from "@memcard/db";
import { authVerifications, users } from "@memcard/db/schema";
import { and, eq } from "drizzle-orm";
import { CoreError } from "./errors.ts";

/**
 * Email verification. Accounts made with an email and password, while the
 * site can send email, start unverified: they can browse, log and rate, but
 * can't publish text or pictures (reviews, session notes, comments, community
 * posts, shelves, a new name or bio, an uploaded picture) until they follow
 * the link in their email. Google and Discord sign-ins,
 * and every account from before verification existed, count as verified.
 *
 * Which accounts still have to verify is a mark next to Better Auth's tokens
 * (`email-unverified:<user>`), written at sign-up and removed when the link is
 * followed, rather than `users.email_verified` alone: that is false for every
 * older account, which must not be locked out.
 */
const PENDING = "email-unverified:";
const markId = (userId: string) => `${PENDING}${userId}`;
/** The mark waits however long it takes. */
const NEVER = new Date("9999-12-31T00:00:00Z");

/** Records that a new account has to verify its address (called at sign-up). */
export async function requireEmailVerification(db: DbOrTx, userId: string) {
  const id = markId(userId);
  await db
    .insert(authVerifications)
    .values({ id, identifier: id, value: userId, expiresAt: NEVER })
    .onConflictDoNothing();
}

/** The address is verified (or the account is deleted): nothing left to wait for. */
export async function clearEmailVerification(db: DbOrTx, userId: string) {
  await db.delete(authVerifications).where(eq(authVerifications.id, markId(userId)));
}

/** Whether the account still has to verify its address before writing anything public. */
export async function needsEmailVerification(db: DbOrTx, userId: string) {
  const [row] = await db
    .select({ verified: users.emailVerified })
    .from(authVerifications)
    .innerJoin(users, eq(users.id, authVerifications.value))
    .where(and(eq(authVerifications.id, markId(userId)), eq(users.id, userId)));
  return Boolean(row && !row.verified);
}

/** Refuses public writing from an account that hasn't verified its address yet. */
export async function assertCanPostPublicly(db: DbOrTx, userId: string) {
  if (await needsEmailVerification(db, userId))
    throw new CoreError(
      "unverified",
      "Verify your email address first: follow the link we sent you, then try again.",
    );
}
