import type { DbOrTx } from "@memcard/db";
import { games, libraryEntries } from "@memcard/db/schema";
import { and, eq } from "drizzle-orm";
import { notFound } from "./errors.ts";
import { type LibraryStatus, parse, statusSchema } from "./validation.ts";

// Not exported from index.ts: pages and actions go through setStatus, which counts the hourly limit.

/** setStatus without the hourly limit, for saves (which count against their own). */
export async function writeStatus(
  db: DbOrTx,
  userId: string,
  gameId: string,
  status: LibraryStatus | null,
) {
  if (status === null) {
    await db
      .delete(libraryEntries)
      .where(and(eq(libraryEntries.userId, userId), eq(libraryEntries.gameId, gameId)));
    return null;
  }
  const value = parse(statusSchema, status);
  const [game] = await db.select({ id: games.id }).from(games).where(eq(games.id, gameId));
  if (!game) throw notFound("Game");
  await db
    .insert(libraryEntries)
    .values({ userId, gameId, status: value })
    .onConflictDoUpdate({
      target: [libraryEntries.userId, libraryEntries.gameId],
      // Theirs from now on, even if it came from their Steam wishlist.
      set: { status: value, syncedFrom: null, updatedAt: new Date() },
    });
  return value;
}
