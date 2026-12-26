import type { DbOrTx } from "@memcard/db";
import { games, libraryEntries } from "@memcard/db/schema";
import { and, asc, count, desc, eq, gte, inArray, lte, not, type SQL, sql } from "drizzle-orm";
import {
  escapeLike,
  type GameSummary,
  hasOnlyYear,
  isGoty,
  normalizeSearchText,
  primaryGenreSlug,
  searchText,
  summaryColumns,
} from "./games.ts";
import { assertWithinLimit } from "./limits.ts";
import { dayAfter } from "./release-dates.ts";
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

/**
 * Puts a game on the user's wishlist, or takes it off, and returns the status it has then. One with
 * another status (it's in their queue, say) stays as it is.
 */
export async function wishFor(db: DbOrTx, userId: string, gameId: string, wish: boolean) {
  await assertWithinLimit(db, userId, "status");
  if ((await getStatus(db, userId, gameId)) === (wish ? null : "wishlist"))
    return writeStatus(db, userId, gameId, wish ? "wishlist" : null);
  return getStatus(db, userId, gameId);
}

/** The user's status for each of the games that fit, by its id. */
async function listStatuses(
  db: DbOrTx,
  userId: string,
  which: SQL,
): Promise<Record<string, LibraryStatus>> {
  const rows = await db
    .select({ id: libraryEntries.gameId, status: libraryEntries.status })
    .from(libraryEntries)
    .innerJoin(games, eq(games.id, libraryEntries.gameId))
    .where(and(eq(libraryEntries.userId, userId), which));
  return Object.fromEntries(rows.map(({ id, status }) => [id, status]));
}

/** The user's status for each game that came out on a day or later, or is still to come, by its id. */
export const listStatusesSince = (db: DbOrTx, userId: string, day: string) =>
  listStatuses(db, userId, gte(games.firstReleasedOn, day));

/** The user's status for each of these games, by its id. Those without one are left out. */
export const listStatusesAmong = (db: DbOrTx, userId: string, gameIds: string[]) =>
  listStatuses(db, userId, inArray(games.id, gameIds));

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
 * to, and what just arrived. Those without a day yet, only a year, aren't
 * among them. `today` is a date (YYYY-MM-DD).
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
  return db
    .select(summaryColumns)
    .from(libraryEntries)
    .innerJoin(games, eq(games.id, libraryEntries.gameId))
    .where(
      and(
        eq(libraryEntries.userId, userId),
        inArray(libraryEntries.status, ["wishlist", "queued"]),
        gte(games.firstReleasedOn, dayAfter(today, -behind)),
        lte(games.firstReleasedOn, dayAfter(today, ahead)),
        not(hasOnlyYear),
      ),
    )
    .orderBy(asc(games.firstReleasedOn), asc(games.title))
    .limit(limit);
}
