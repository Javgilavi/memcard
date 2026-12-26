import { createHash, randomUUID } from "node:crypto";
import type { DbOrTx } from "@memcard/db";
import { authAccounts, connectedAccounts, users } from "@memcard/db/schema";
import { and, eq, isNotNull, ne, or } from "drizzle-orm";
import { z } from "zod";
import { CoreError } from "./errors.ts";
import { assertWithinLimit } from "./limits.ts";
import { isHandleTaken } from "./profiles.ts";
import { emailSchema, handleSchema, nameSchema, parse } from "./validation.ts";

/**
 * Signing in with Steam. Connecting Steam brings games; it doesn't open the account, because then
 * whoever connects a Steam account in a session that isn't theirs could come back at any time. It
 * does for players who made their account with Steam, and for those who turn it on in Settings,
 * with their password. It's one more row next to Better Auth's sign-in methods, and like the
 * password it goes when someone proves the address is theirs (account.ts).
 */
export const STEAM_SIGN_IN = "steam";

/** Whose Steam account this is, and whether it signs them in. Null when nobody has it here. */
export async function findSteamPlayer(db: DbOrTx, steamId: string) {
  const [method] = await db
    .select({ userId: authAccounts.userId })
    .from(authAccounts)
    .where(and(eq(authAccounts.providerId, STEAM_SIGN_IN), eq(authAccounts.accountId, steamId)));
  if (method) return { userId: method.userId, signsIn: true };
  const [connected] = await db
    .select({ userId: connectedAccounts.userId })
    .from(connectedAccounts)
    .where(and(eq(connectedAccounts.provider, "steam"), eq(connectedAccounts.externalId, steamId)));
  return connected ? { userId: connected.userId, signsIn: false } : null;
}

const newPlayerSchema = z.object({ name: nameSchema, handle: handleSchema, email: emailSchema });

/**
 * What someone who comes from Steam chose for their new account, checked field by field. Tries are
 * counted per Steam account (as a hash, for an hour), or the form would tell which addresses have
 * an account to whoever asks fast enough.
 */
export async function checkNewSteamPlayer(
  db: DbOrTx,
  steamId: string,
  input: { name: string; handle: string; email: string },
) {
  const data = parse(newPlayerSchema, input);
  const key = createHash("sha256").update(`steam:${steamId}`).digest("hex").slice(0, 32);
  await assertWithinLimit(db, key, "steam-sign-up");
  const [handleTaken, [sameEmail]] = await Promise.all([
    isHandleTaken(db, data.handle),
    db.select({ id: users.id }).from(users).where(eq(users.email, data.email)),
  ]);
  const fields = {
    ...(handleTaken ? { handle: "That handle is taken" } : {}),
    ...(sameEmail ? { email: "There's already an account with this email" } : {}),
  };
  const problem = Object.values(fields)[0];
  if (problem) throw new CoreError("conflict", problem, fields);
  return data;
}

/** Whether Steam signs this player in: "only" when they have no other way. */
export async function getSteamSignIn(db: DbOrTx, userId: string): Promise<"off" | "on" | "only"> {
  const methods = await db
    .select({ provider: authAccounts.providerId })
    .from(authAccounts)
    .where(
      and(
        eq(authAccounts.userId, userId),
        or(ne(authAccounts.providerId, "credential"), isNotNull(authAccounts.password)),
      ),
    );
  if (!methods.some((method) => method.provider === STEAM_SIGN_IN)) return "off";
  return methods.length > 1 ? "on" : "only";
}

/** Lets the Steam account they've connected sign them in. The caller has checked who's asking. */
export async function allowSteamSignIn(db: DbOrTx, userId: string) {
  const [steam] = await db
    .select({ id: connectedAccounts.externalId })
    .from(connectedAccounts)
    .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, "steam")));
  if (!steam) throw new CoreError("not_found", "Steam isn't connected");
  await db
    .insert(authAccounts)
    .values({
      id: randomUUID(),
      accountId: steam.id,
      providerId: STEAM_SIGN_IN,
      userId,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing();
}

/** Steam no longer signs them in. Refused while it's their only way in: they'd be locked out. */
export async function stopSteamSignIn(db: DbOrTx, userId: string) {
  if ((await getSteamSignIn(db, userId)) === "only")
    throw new CoreError(
      "conflict",
      "Steam is the only way into your account. Set a password first, in Settings → Account.",
    );
  await db
    .delete(authAccounts)
    .where(and(eq(authAccounts.userId, userId), eq(authAccounts.providerId, STEAM_SIGN_IN)));
}
