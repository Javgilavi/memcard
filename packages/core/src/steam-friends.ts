import type { DbOrTx } from "@memcard/db";
import { connectedAccounts, follows, notifications, users } from "@memcard/db/schema";
import { and, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { notFound } from "./errors.ts";
import { notifyMany } from "./notifications.ts";
import { personFields, personId } from "./people.ts";
import { notBlocked, type SafetyOptions } from "./safety.ts";
import { assertNotSuspended } from "./standing.ts";

/**
 * Finding one's Steam friends on memcard. Both have to want it: whoever looks for theirs can be
 * found by them from then on, and finds only those who looked too. The list of friends is read
 * from Steam each time a player asks (integrations: readSteamFriends) and never kept.
 */

const steamOf = (userId: string) =>
  and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, "steam"));

/** More than anyone could have here: Steam allows 2,000 friends at most. */
const MOST = 2000;

/**
 * The players among these SteamIDs, a player's friends on Steam. Their first time looking, those
 * found hear that they're here, unless they already follow them.
 */
export async function findSteamFriends(
  db: DbOrTx,
  userId: string,
  steamIds: string[],
  { safety, now = new Date() }: { now?: Date } & SafetyOptions = {},
) {
  await assertNotSuspended(db, userId);
  // Not in one transaction with the search: of two friends looking at the same moment, at least
  // one has to see the other.
  const [account] = await db
    .select({ findableSince: connectedAccounts.findableSince })
    .from(connectedAccounts)
    .where(steamOf(userId));
  if (!account) throw notFound("Steam account");
  const first = await db
    .update(connectedAccounts)
    .set({ findableSince: now })
    .where(and(steamOf(userId), isNull(connectedAccounts.findableSince)))
    .returning({ id: connectedAccounts.id });
  if (steamIds.length === 0) return [];

  const found = await db
    .select({
      ...personFields(userId),
      /** What they're called there: how the player knows them. */
      steamName: connectedAccounts.displayName,
      followsYou: sql<boolean>`exists (select 1 from ${follows} f
        where f.follower_id = ${personId} and f.followed_id = ${userId})`,
    })
    .from(connectedAccounts)
    .innerJoin(users, eq(users.id, connectedAccounts.userId))
    .where(
      and(
        eq(connectedAccounts.provider, "steam"),
        inArray(connectedAccounts.externalId, steamIds.slice(0, MOST)),
        isNotNull(connectedAccounts.findableSince),
        ne(users.id, userId),
        notBlocked(userId, users.id, { safety }),
      ),
    )
    .orderBy(sql`lower(${users.name})`, users.id)
    .limit(100);
  if (first.length > 0)
    await notifyMany(
      db,
      found
        .filter((friend) => !friend.followsYou)
        .map((friend) => ({ userId: friend.id, actorId: userId, kind: "steam_friend" })),
    );
  return found;
}

export type SteamFriend = Awaited<ReturnType<typeof findSteamFriends>>[number];

/** Their Steam friends can't find them any more. */
export async function stopBeingFound(db: DbOrTx, userId: string) {
  await db.transaction(async (tx) => {
    await tx.update(connectedAccounts).set({ findableSince: null }).where(steamOf(userId));
    await takeBackSteamNews(tx, userId);
  });
}

/** Friends who haven't read yet that a player is here won't: they stopped it, or changed accounts. */
export async function takeBackSteamNews(db: DbOrTx, userId: string) {
  await db
    .delete(notifications)
    .where(
      and(
        eq(notifications.actorId, userId),
        eq(notifications.kind, "steam_friend"),
        isNull(notifications.readAt),
      ),
    );
}
