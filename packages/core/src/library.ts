import type { DbOrTx } from "@memcard/db";
import { games, libraryEntries } from "@memcard/db/schema";
import { and, asc, desc, eq } from "drizzle-orm";
import { notFound } from "./errors.ts";
import { isGoty, primaryGenreSlug } from "./games.ts";
import { assertWithinLimit } from "./limits.ts";
import { type LibraryStatus, parse, statusSchema } from "./validation.ts";

/** Sets or clears (`null`) the user's current status for a game. */
export async function setStatus(
  db: DbOrTx,
  userId: string,
  gameId: string,
  status: LibraryStatus | null,
) {
  await assertWithinLimit(db, userId, "status");
  return writeStatus(db, userId, gameId, status);
}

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
      set: { status: value, updatedAt: new Date() },
    });
  return value;
}

export async function getStatus(db: DbOrTx, userId: string, gameId: string) {
  const [row] = await db
    .select({ status: libraryEntries.status })
    .from(libraryEntries)
    .where(and(eq(libraryEntries.userId, userId), eq(libraryEntries.gameId, gameId)));
  return row?.status ?? null;
}

export type LibrarySort = "added" | "title" | "release";

/** Games with a given status, e.g. the Queue or what the user is playing now. */
export async function listByStatus(
  db: DbOrTx,
  userId: string,
  status: LibraryStatus,
  options: { sort?: LibrarySort; limit?: number } = {},
) {
  const order = {
    added: desc(libraryEntries.updatedAt),
    title: asc(games.title),
    release: desc(games.firstReleasedOn),
  }[options.sort ?? "added"];
  return db
    .select({
      id: games.id,
      slug: games.slug,
      title: games.title,
      coverUrl: games.coverUrl,
      firstReleasedOn: games.firstReleasedOn,
      primaryGenre: primaryGenreSlug,
      goty: isGoty,
      since: libraryEntries.updatedAt,
    })
    .from(libraryEntries)
    .innerJoin(games, eq(games.id, libraryEntries.gameId))
    .where(and(eq(libraryEntries.userId, userId), eq(libraryEntries.status, status)))
    .orderBy(order, asc(games.title))
    .limit(options.limit ?? 200);
}
