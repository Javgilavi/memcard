import { createHash } from "node:crypto";
import type { DbOrTx } from "@memcard/db";
import {
  oauthAccessTokens,
  oauthClients,
  oauthConsents,
  oauthRefreshTokens,
} from "@memcard/db/schema";
import { and, desc, eq, isNull, lt, notExists } from "drizzle-orm";
import { CoreError } from "./errors.ts";
import { assertWithinLimit } from "./limits.ts";

/**
 * AI assistants a player connected to their account (Claude, ChatGPT…) through memcard's
 * sign-in for assistants (OAuth, lib/auth.ts in the web app). A connection is the player's
 * consent to one client; the assistant's tokens only work while it exists, so removing it
 * disconnects the assistant at once.
 */

/** What memcard shows about a client on the consent page and in Settings. */
export async function getOAuthClient(db: DbOrTx, clientId: string) {
  const [row] = await db
    .select({
      clientId: oauthClients.clientId,
      name: oauthClients.name,
      uri: oauthClients.uri,
      redirectUris: oauthClients.redirectUris,
      disabled: oauthClients.disabled,
    })
    .from(oauthClients)
    .where(eq(oauthClients.clientId, clientId));
  return row ?? null;
}

/** The assistants a player connected, most recent first. */
export async function listConnectedApps(db: DbOrTx, userId: string) {
  return db
    .select({
      clientId: oauthConsents.clientId,
      name: oauthClients.name,
      uri: oauthClients.uri,
      scopes: oauthConsents.scopes,
      connectedAt: oauthConsents.createdAt,
    })
    .from(oauthConsents)
    .innerJoin(oauthClients, eq(oauthClients.clientId, oauthConsents.clientId))
    .where(eq(oauthConsents.userId, userId))
    .orderBy(desc(oauthConsents.createdAt));
}

const REGISTRATION_BYTES = 8_000;
const UNUSED_DAYS = 30;

/**
 * Assistants register themselves before anyone signs in, so what arrives is kept small and
 * counted per network address (stored as a hash, for an hour). Registrations nobody connected
 * within a month go; an assistant that comes back registers again.
 */
export async function admitAppRegistration(
  db: DbOrTx,
  input: { address: string; body: unknown },
  now = new Date(),
) {
  if (JSON.stringify(input.body ?? null).length > REGISTRATION_BYTES)
    throw new CoreError("invalid", "That registration is too long");
  const address = createHash("sha256").update(input.address).digest("hex").slice(0, 32);
  await assertWithinLimit(db, address, "register-app", now);
  await db
    .delete(oauthClients)
    .where(
      and(
        isNull(oauthClients.userId),
        lt(oauthClients.createdAt, new Date(now.getTime() - UNUSED_DAYS * 86_400_000)),
        notExists(
          db
            .select({ id: oauthConsents.id })
            .from(oauthConsents)
            .where(eq(oauthConsents.clientId, oauthClients.clientId)),
        ),
      ),
    );
}

/** Whether a player's connection to this assistant still stands (checked on every MCP call). */
export async function isAppConnected(db: DbOrTx, userId: string, clientId: string) {
  const [row] = await db
    .select({ id: oauthConsents.id })
    .from(oauthConsents)
    .where(and(eq(oauthConsents.userId, userId), eq(oauthConsents.clientId, clientId)))
    .limit(1);
  return Boolean(row);
}

/**
 * Disconnects every assistant. A new password has to lock out whoever got in with the old
 * one, and assistants they connected would otherwise keep working without a session.
 */
export async function disconnectAllApps(db: DbOrTx, userId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(oauthAccessTokens).where(eq(oauthAccessTokens.userId, userId));
    await tx.delete(oauthRefreshTokens).where(eq(oauthRefreshTokens.userId, userId));
    await tx.delete(oauthConsents).where(eq(oauthConsents.userId, userId));
  });
}

/** Disconnects an assistant: its consent and every token it holds for this player. */
export async function disconnectApp(db: DbOrTx, userId: string, clientId: string) {
  await db.transaction(async (tx) => {
    await tx
      .delete(oauthAccessTokens)
      .where(and(eq(oauthAccessTokens.userId, userId), eq(oauthAccessTokens.clientId, clientId)));
    await tx
      .delete(oauthRefreshTokens)
      .where(and(eq(oauthRefreshTokens.userId, userId), eq(oauthRefreshTokens.clientId, clientId)));
    await tx
      .delete(oauthConsents)
      .where(and(eq(oauthConsents.userId, userId), eq(oauthConsents.clientId, clientId)));
  });
}
