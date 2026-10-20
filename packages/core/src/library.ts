import type { DbOrTx } from "@memcard/db";
import { games, libraryEntries } from "@memcard/db/schema";
import { and, asc, desc, eq } from "drizzle-orm";
import { isGoty, primaryGenreSlug } from "./games.ts";
import { assertWithinLimit } from "./limits.ts";
import { writeStatus } from "./status.ts";
import type { LibraryStatus } from "./validation.ts";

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
