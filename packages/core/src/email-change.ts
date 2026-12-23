import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Db, DbOrTx } from "@memcard/db";
import { authVerifications, users } from "@memcard/db/schema";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { clearEmailVerification, needsEmailVerification } from "./email-verification.ts";
import { CoreError } from "./errors.ts";
import { assertWithinLimit } from "./limits.ts";
import { clearResetLinks } from "./password-reset.ts";

/**
 * Changing an account's email address. The address only changes once someone
 * who reads the new one follows the link sent there, so a typo can't lock a
 * player out. One change waits per account (`email-change:<user>` next to
 * Better Auth's tokens), holding the new address and a hash of the link's
 * token; asking again replaces it.
 */
const pendingId = (userId: string) => `email-change:${userId}`;
const HOUR = 60 * 60 * 1000;
const digest = (secret: string) => createHash("sha256").update(secret).digest("hex");

const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

/**
 * Notes the change and returns what to email to the new address, or null when
 * another account has it: the player is told the same either way, so the form
 * doesn't reveal who is signed up. The caller has checked the password.
 */
export async function requestEmailChange(
  db: DbOrTx,
  userId: string,
  input: string,
  now = new Date(),
): Promise<{ email: string; token: string } | null> {
  const parsed = emailSchema.safeParse(input);
  if (!parsed.success)
    throw new CoreError("invalid", "Enter an email address", { email: "Enter an email address" });
  const email = parsed.data;
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  if (user?.email === email)
    throw new CoreError("invalid", "That's already your address", {
      email: "That's already your address",
    });
  await assertWithinLimit(db, userId, "verify-email", now);
  if (await emailTaken(db, email)) {
    await clearEmailChange(db, userId);
    return null;
  }
  const secret = randomBytes(24).toString("base64url");
  const id = pendingId(userId);
  const row = {
    value: JSON.stringify({ email, hash: digest(secret) }),
    expiresAt: new Date(now.getTime() + HOUR),
    updatedAt: now,
  };
  await db
    .insert(authVerifications)
    .values({ id, identifier: id, createdAt: now, ...row })
    .onConflictDoUpdate({ target: authVerifications.id, set: row });
  return { email, token: `${Buffer.from(userId).toString("base64url")}.${secret}` };
}

/** The change a link would make, or null when it's wrong, used or out of date. */
export async function readEmailChange(db: DbOrTx, token: string, now = new Date()) {
  const [id, secret, extra] = token.split(".");
  if (!id || !secret || extra !== undefined) return null;
  const userId = Buffer.from(id, "base64url").toString();
  // Not text Postgres can look up, so not one of our ids.
  if (userId.includes("\0")) return null;
  const [row] = await db
    .select({ value: authVerifications.value })
    .from(authVerifications)
    .where(and(eq(authVerifications.id, pendingId(userId)), gt(authVerifications.expiresAt, now)));
  if (!row) return null;
  const { email, hash } = JSON.parse(row.value) as { email: string; hash: string };
  return timingSafeEqual(Buffer.from(digest(secret)), Buffer.from(hash)) ? { userId, email } : null;
}

/**
 * Makes the change: the new address is verified (its owner followed the link),
 * and links to set a new password sent to the old one stop working. Returns
 * the old address if it had been verified, to tell its owner; null when the
 * link isn't valid any more.
 */
export async function confirmEmailChange(
  db: Db,
  token: string,
  now = new Date(),
): Promise<{ userId: string; tell: string | null } | null> {
  return db.transaction(async (tx) => {
    const change = await readEmailChange(tx, token, now);
    if (!change) return null;
    // Two clicks at once: the row goes to one of them.
    const used = await tx
      .delete(authVerifications)
      .where(eq(authVerifications.id, pendingId(change.userId)))
      .returning({ id: authVerifications.id });
    if (used.length === 0 || (await emailTaken(tx, change.email))) return null;
    const [old] = await tx
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, change.userId));
    if (!old) return null;
    const unproven = await needsEmailVerification(tx, change.userId);
    await tx
      .update(users)
      .set({ email: change.email, emailVerified: true })
      .where(eq(users.id, change.userId));
    await clearEmailVerification(tx, change.userId);
    await clearResetLinks(tx, change.userId);
    return { userId: change.userId, tell: unproven ? null : old.email };
  });
}

/** Forgets a change that's waiting (or the account is deleted). */
export async function clearEmailChange(db: DbOrTx, userId: string) {
  await db.delete(authVerifications).where(eq(authVerifications.id, pendingId(userId)));
}

async function emailTaken(db: DbOrTx, email: string) {
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  return Boolean(row);
}
