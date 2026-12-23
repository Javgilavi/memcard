import type { DbOrTx } from "@memcard/db";
import { games, libraryEntries } from "@memcard/db/schema";
import { and, asc, count, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import {
  escapeLike,
  type GameSummary,
  isGoty,
  normalizeSearchText,
  primaryGenreSlug,
  searchText,
  summaryColumns,
} from "./games.ts";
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

/** How many games the user has on each status; statuses without games are 0. */
export async function countByStatus(
  db: DbOrTx,
  userId: string,
): Promise<Record<LibraryStatus, number>> {
  const rows = await db
    .select({ status: libraryEntries.status, n: count() })
    .from(libraryEntries)
    .where(eq(libraryEntries.userId, userId))
    .groupBy(libraryEntries.status);
  const none = { queued: 0, wishlist: 0, playing: 0, paused: 0, finished: 0, dropped: 0 };
  return { ...none, ...Object.fromEntries(rows.map((r) => [r.status, r.n])) };
}

/**
 * Games with a given status, e.g. the Queue or what the user is playing now.
 * `search` keeps titles containing every word of it, compared the way the
 * catalogue search does (no accents, no punctuation).
 */
export async function listByStatus(
  db: DbOrTx,
  userId: string,
  status: LibraryStatus,
  options: { sort?: LibrarySort; search?: string; offset?: number; limit?: number } = {},
) {
  const order = {
    added: desc(libraryEntries.updatedAt),
    title: asc(games.title),
    // Games without a date last, not first as Postgres would put them.
    release: sql`${games.firstReleasedOn} desc nulls last`,
  }[options.sort ?? "added"];
  const words = normalizeSearchText((options.search ?? "").slice(0, 100))
    .split(" ")
    .filter(Boolean)
    .slice(0, 8);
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
    .where(
      and(
        eq(libraryEntries.userId, userId),
        eq(libraryEntries.status, status),
        ...words.map((word) => sql`${searchText} like ${`%${escapeLike(word)}%`}`),
      ),
    )
    .orderBy(order, asc(games.title), asc(games.id))
    .limit(options.limit ?? 200)
    .offset(options.offset ?? 0);
}

/**
 * Games the user wants (wishlist or queue) that come out within `ahead` days
 * or came out in the last `behind` days, soonest first: what to look forward
 * to, and what just arrived. `today` is a date (YYYY-MM-DD).
 */
export async function listAwaitedReleases(
  db: DbOrTx,
  userId: string,
  today: string,
  {
    ahead = 120,
    behind = 14,
    limit = 12,
  }: { ahead?: number; behind?: number; limit?: number } = {},
): Promise<GameSummary[]> {
  const day = (offset: number) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };
  return db
    .select(summaryColumns)
    .from(libraryEntries)
    .innerJoin(games, eq(games.id, libraryEntries.gameId))
    .where(
      and(
        eq(libraryEntries.userId, userId),
        inArray(libraryEntries.status, ["wishlist", "queued"]),
        gte(games.firstReleasedOn, day(-behind)),
        lte(games.firstReleasedOn, day(ahead)),
      ),
    )
    .orderBy(asc(games.firstReleasedOn), asc(games.title))
    .limit(limit);
}
