import type { DbOrTx } from "@memcard/db";
import { connectedAccounts, gameLinks, libraryEntries, saves } from "@memcard/db/schema";
import { and, eq, isNotNull, sql } from "drizzle-orm";

/**
 * A player's Steam wishlist, on theirs here. They ask for it once (Settings, or their wishlist
 * itself); from then on what they add there comes by itself, and what they buy moves to their
 * queue. It never touches what they chose here: a game with a status or a save stays as it is, and
 * one they took off their wishlist here doesn't come back.
 */

const steam = (userId: string) =>
  and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, "steam"));

/**
 * Adds what's on their Steam wishlist, the last game they added there first, and remembers how far
 * it was read. Returns how many are new here.
 */
export async function addSteamWishlist(
  db: DbOrTx,
  userId: string,
  gameIds: string[],
  {
    readFrom,
    until,
    now = new Date(),
  }: {
    /** The Steam account it was read from. */
    readFrom: string;
    /** When they added the last of them there. */
    until: Date;
    now?: Date;
  },
): Promise<number> {
  return db.transaction(async (tx) => {
    // Locked, as a sync does. Disconnected or replaced while Steam was answering: not theirs now.
    const [linked] = await tx
      .select({ externalId: connectedAccounts.externalId })
      .from(connectedAccounts)
      .where(steam(userId))
      .for("update");
    if (linked?.externalId !== readFrom) return 0;
    // They're all added now, but keep Steam's order: a millisecond apart.
    const added = await tx.execute<{ game_id: string }>(sql`
      insert into ${libraryEntries} (user_id, game_id, status, synced_from, created_at, updated_at)
      select ${userId}, wished.id, 'wishlist', 'steam', ${now.toISOString()}::timestamptz,
             ${now.toISOString()}::timestamptz - wished.place * interval '1 millisecond'
        from (select id, min(place) as place
                from unnest(${sql.param(gameIds)}::uuid[]) with ordinality given(id, place)
               group by id) wished
       where not exists (select 1 from ${saves} s
                          where s.user_id = ${userId} and s.game_id = wished.id)
      on conflict do nothing
      returning game_id`);
    await tx.update(connectedAccounts).set({ wishlistUntil: until }).where(steam(userId));
    return added.length;
  });
}

/** Stops bringing it. What came stays. */
export async function stopSteamWishlist(db: DbOrTx, userId: string) {
  await db.update(connectedAccounts).set({ wishlistUntil: null }).where(steam(userId));
}

/**
 * Games that came from their Steam wishlist and they have on Steam now go from their wishlist to
 * their queue. `ownedUrls` are the Steam pages of everything they own.
 */
export async function queueBoughtWishes(
  db: DbOrTx,
  userId: string,
  ownedUrls: string[],
  now = new Date(),
): Promise<number> {
  const moved = await db
    .update(libraryEntries)
    .set({ status: "queued", updatedAt: now })
    .where(
      and(
        eq(libraryEntries.userId, userId),
        eq(libraryEntries.status, "wishlist"),
        isNotNull(libraryEntries.syncedFrom),
        sql`exists (select 1 from ${gameLinks} l
              where l.game_id = ${libraryEntries.gameId} and l.kind = 'steam'
                and l.url = any(${sql.param(ownedUrls)}::text[]))`,
      ),
    )
    .returning({ gameId: libraryEntries.gameId });
  return moved.length;
}
