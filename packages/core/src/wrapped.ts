import type { DbOrTx } from "@memcard/db";
import { games, genres, platforms, playSessions, reviews, saves } from "@memcard/db/schema";
import { and, asc, count, desc, eq, isNotNull, sql } from "drizzle-orm";
import { type GameSummary, summaryColumns } from "./games.ts";

/**
 * A player's year on memcard ("Wrapped"): what they played, finished, loved
 * and spent the most time on. A save belongs to the year it happened, the same
 * rule as the stats page: finished, else started, else logged.
 */
const playedOn = sql`coalesce(${saves.finishedOn}, ${saves.startedOn}, ${saves.createdAt}::date)`;
const playedYear = sql<number>`extract(year from ${playedOn})::int`;
const playedMonth = sql<number>`extract(month from ${playedOn})::int`;

/** Years before memcard (or far in the future) aren't worth a page. */
export function isWrappedYear(year: number, today = new Date()) {
  return Number.isInteger(year) && year >= 2000 && year <= today.getUTCFullYear();
}

export interface YearInReview {
  year: number;
  saves: number;
  games: number;
  finished: number;
  reviews: number;
  rated: number;
  ratingAvg: number | null;
  minutes: number;
  /** Saves per month, January first. */
  byMonth: number[];
  topGenre: { slug: string; name: string; count: number } | null;
  topPlatform: { name: string; count: number } | null;
  /** The highest-rated game of the year. */
  favourite: (GameSummary & { rating: number }) | null;
  /** The game with the most hours logged in sessions that year. */
  mostPlayed: (GameSummary & { minutes: number }) | null;
  firstGame: GameSummary | null;
  /** Up to 12 games of the year, best rated first, for the cover wall. */
  covers: GameSummary[];
}

export async function getYearInReview(
  db: DbOrTx,
  userId: string,
  year: number,
): Promise<YearInReview> {
  const inYear = and(eq(saves.userId, userId), eq(playedYear, year));
  const sessionsInYear = and(
    eq(saves.userId, userId),
    sql`extract(year from ${playSessions.playedOn})::int = ${year}`,
    isNotNull(playSessions.minutes),
  );

  const [totals, months, genreRows, platformRows, favourite, mostPlayed, first, covers, minutes] =
    await Promise.all([
      db
        .select({
          saves: count(),
          games: sql<number>`count(distinct ${saves.gameId})::int`,
          finished: sql<number>`count(${saves.finishedOn})::int`,
          rated: count(saves.rating),
          ratingAvg: sql<number | null>`avg(${saves.rating})::real`,
          reviews: sql<number>`count(${reviews.saveId})::int`,
        })
        .from(saves)
        .leftJoin(reviews, eq(reviews.saveId, saves.id))
        .where(inYear),
      db
        .select({ month: playedMonth, count: count() })
        .from(saves)
        .where(inYear)
        .groupBy(playedMonth),
      // Each game counts once, under its main genre (the one that colours its card).
      db
        .select({ slug: genres.slug, name: genres.name, count: count() })
        .from(saves)
        .innerJoin(games, eq(games.id, saves.gameId))
        .innerJoin(genres, eq(genres.id, games.primaryGenreId))
        .where(inYear)
        .groupBy(genres.id)
        .orderBy(desc(count()), asc(genres.name))
        .limit(1),
      db
        .select({ name: platforms.name, count: count() })
        .from(saves)
        .innerJoin(platforms, eq(platforms.id, saves.platformId))
        .where(inYear)
        .groupBy(platforms.id)
        .orderBy(desc(count()), asc(platforms.name))
        .limit(1),
      db
        .select({ ...summaryColumns, rating: sql<number>`${saves.rating}` })
        .from(saves)
        .innerJoin(games, eq(games.id, saves.gameId))
        .where(and(inYear, isNotNull(saves.rating)))
        .orderBy(desc(saves.rating), desc(playedOn), asc(games.title))
        .limit(1),
      db
        .select({ ...summaryColumns, minutes: sql<number>`sum(${playSessions.minutes})::int` })
        .from(playSessions)
        .innerJoin(saves, eq(saves.id, playSessions.saveId))
        .innerJoin(games, eq(games.id, saves.gameId))
        .where(sessionsInYear)
        .groupBy(games.id)
        .orderBy(desc(sql`sum(${playSessions.minutes})`), asc(games.title))
        .limit(1),
      db
        .select(summaryColumns)
        .from(saves)
        .innerJoin(games, eq(games.id, saves.gameId))
        .where(inYear)
        .orderBy(asc(playedOn), asc(saves.createdAt))
        .limit(1),
      db
        .selectDistinctOn([games.id], {
          ...summaryColumns,
          best: sql<number>`coalesce(${saves.rating}, 0)`,
        })
        .from(saves)
        .innerJoin(games, eq(games.id, saves.gameId))
        .where(inYear)
        .orderBy(games.id, desc(sql`coalesce(${saves.rating}, 0)`)),
      db
        .select({ minutes: sql<number>`coalesce(sum(${playSessions.minutes}), 0)::int` })
        .from(playSessions)
        .innerJoin(saves, eq(saves.id, playSessions.saveId))
        .where(sessionsInYear),
    ]);

  const row = totals[0];
  return {
    year,
    saves: row?.saves ?? 0,
    games: row?.games ?? 0,
    finished: row?.finished ?? 0,
    reviews: row?.reviews ?? 0,
    rated: row?.rated ?? 0,
    ratingAvg: row?.ratingAvg ?? null,
    minutes: minutes[0]?.minutes ?? 0,
    byMonth: Array.from(
      { length: 12 },
      (_, i) => months.find((m) => m.month === i + 1)?.count ?? 0,
    ),
    topGenre: genreRows[0] ?? null,
    topPlatform: platformRows[0] ?? null,
    favourite: favourite[0] ?? null,
    mostPlayed: mostPlayed[0] && mostPlayed[0].minutes > 0 ? mostPlayed[0] : null,
    firstGame: first[0] ?? null,
    covers: covers
      .sort((a, b) => b.best - a.best || a.title.localeCompare(b.title))
      .slice(0, 12)
      .map(({ best: _best, ...game }) => game),
  };
}

/** The years a player has saves in, newest first: the Wrapped pages worth linking to. */
export async function listWrappedYears(db: DbOrTx, userId: string): Promise<number[]> {
  const rows = await db
    .selectDistinct({ year: playedYear })
    .from(saves)
    .where(eq(saves.userId, userId))
    .orderBy(desc(playedYear));
  return rows.map((r) => r.year);
}
