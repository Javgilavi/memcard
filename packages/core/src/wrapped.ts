import type { DbOrTx } from "@memcard/db";
import {
  follows,
  games,
  genres,
  notifications,
  platforms,
  playSessions,
  reviews,
  saves,
  users,
} from "@memcard/db/schema";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { utcDay } from "./daily.ts";
import { type GameSummary, summaryColumns } from "./games.ts";
import { listPlayedMonths } from "./months.ts";
import { notBlocked, type SafetyOptions } from "./safety.ts";
import {
  boundsOf,
  dayIn,
  favouriteOf,
  finishedIn,
  inSpan,
  judgedIn,
  mostPlayedOf,
  numbersOf,
  SHELF_ROW,
  type SpanNumbers,
  savesIn,
  startedIn,
  unratedOf,
} from "./spans.ts";
import { listRatingTiers, type RatingTier } from "./tiers.ts";

/**
 * A player's year on memcard ("Wrapped"): what they played, finished, loved
 * and spent the most time on.
 *
 * Which saves are in a year, spans.ts says (`inSpan`): the games, the hours and
 * "most hours" all come from the same set, and connecting Steam doesn't turn a
 * year into "400 games".
 *
 * Ratings have no date of their own, so the favourite and the average only
 * use saves whose own dates (or, undated, whose logging) fall in the year: an
 * old favourite replayed for an evening doesn't become this year's best.
 * Dates are calendar days; timestamps are read in UTC.
 */

/** A main genre only when it clearly leads: at least two games, and no tie for first. */
function mainGenre<T extends { count: number }>(rows: T[]): T | null {
  const [first, second] = rows;
  if (!first || first.count < 2 || (second && second.count === first.count)) return null;
  return first;
}

/** Years before memcard (or in the future) aren't worth a page. */
export function isWrappedYear(year: number, today = new Date()) {
  return Number.isInteger(year) && year >= 2000 && year <= today.getUTCFullYear();
}

/** From this many games on, a year is worth looking back on. */
export const WRAPPED_FROM = 3;

/** The year people look back on around `today` (YYYY-MM-DD): from December until the end of January. */
export function wrappedSeason(today: string): number | null {
  const year = Number(today.slice(0, 4));
  const month = today.slice(5, 7);
  return month === "12" ? year : month === "01" ? year - 1 : null;
}

interface YearNumbers extends SpanNumbers {
  year: number;
}

export interface YearSummary extends YearNumbers {
  /** Up to 12 games of the year, best rated first. */
  covers: GameSummary[];
}

export interface YearInReview extends YearNumbers {
  /** The year before, when there is one to compare with. */
  before: Pick<YearNumbers, "games" | "finished" | "minutes"> | null;
  /** Games active each month, January first: finished, started, played or logged then. */
  byMonth: number[];
  /** The main genre: the one most of the year's games are filed under (each game once). */
  topGenre: { slug: string; name: string; count: number } | null;
  topPlatform: { name: string; count: number } | null;
  /** The highest-rated game of the year (rated saves dated or logged that year). */
  favourite: (GameSummary & { rating: number }) | null;
  /** The game with the most hours logged in sessions that year. */
  mostPlayed: (GameSummary & { minutes: number }) | null;
  firstGame: GameSummary | null;
  /** The year's games by the ratings they got in it, the highest first. */
  tiers: RatingTier[];
  /** The rest of the year's games: played or finished, not rated in it. */
  unrated: { total: number; games: GameSummary[] };
}

function coverWall(db: DbOrTx, userId: string, year: number) {
  // Each game once, at its best rating that year; then the best 12.
  const best = db
    .selectDistinctOn([saves.gameId], {
      gameId: saves.gameId,
      best: sql<number>`coalesce(${saves.rating}, 0)`.as("best"),
    })
    .from(saves)
    .where(savesIn(userId, year))
    .orderBy(saves.gameId, desc(sql`coalesce(${saves.rating}, 0)`))
    .as("best");
  return db
    .select(summaryColumns)
    .from(best)
    .innerJoin(games, eq(games.id, best.gameId))
    .orderBy(desc(best.best), asc(games.title))
    .limit(12);
}

/** The numbers and covers only: what a share card needs, in two queries. */
export async function getYearSummary(
  db: DbOrTx,
  userId: string,
  year: number,
): Promise<YearSummary> {
  const [numbers, covers] = await Promise.all([
    numbersOf(db, userId, year),
    coverWall(db, userId, year),
  ]);
  return { year, ...numbers, covers };
}

/** Everything the Wrapped page shows. Eleven queries, a few at a time, to leave the pool room. */
export async function getYearInReview(
  db: DbOrTx,
  userId: string,
  year: number,
): Promise<YearInReview> {
  const { from, to } = boundsOf(year);
  const ofYear = savesIn(userId, year);

  const [numbers, before, months, genreRows, platformRows] = await Promise.all([
    numbersOf(db, userId, year),
    numbersOf(db, userId, year - 1),
    // Each game once per month it was active in, so a month of daily Steam play isn't
    // flattened into January (the first session of the year).
    db.execute<{ month: number; count: number }>(sql`
      select month, count(distinct game_id)::int as count from (
        select ${saves.gameId} as game_id, extract(month from ${saves.finishedOn})::int as month
          from ${saves} where ${saves.userId} = ${userId} and ${finishedIn(year)}
        union all
        select ${saves.gameId}, extract(month from ${saves.startedOn})::int
          from ${saves} where ${saves.userId} = ${userId} and ${startedIn(year)}
        union all
        select s.game_id, extract(month from ps.played_on)::int
          from ${playSessions} ps join ${saves} s on s.id = ps.save_id
          where s.user_id = ${userId} and ps.played_on >= ${from} and ps.played_on < ${to}
        union all
        select ${saves.gameId}, extract(month from ${saves.createdAt} at time zone 'UTC')::int
          from ${saves} where ${saves.userId} = ${userId} and ${judgedIn(year)}
      ) active group by month`),
    db
      .select({
        slug: genres.slug,
        name: genres.name,
        count: sql<number>`count(distinct ${saves.gameId})::int`,
      })
      .from(saves)
      .innerJoin(games, eq(games.id, saves.gameId))
      .innerJoin(genres, eq(genres.id, games.primaryGenreId))
      .where(ofYear)
      .groupBy(genres.id)
      .orderBy(desc(sql`count(distinct ${saves.gameId})`), asc(genres.name))
      .limit(2),
    db
      .select({ name: platforms.name, count: count() })
      .from(saves)
      .innerJoin(platforms, eq(platforms.id, saves.platformId))
      .where(ofYear)
      .groupBy(platforms.id)
      .orderBy(desc(count()), asc(platforms.name))
      .limit(1),
  ]);

  const [favourite, mostPlayed, first, tiers, unrated] = await Promise.all([
    favouriteOf(db, userId, year),
    mostPlayedOf(db, userId, year),
    db
      .select(summaryColumns)
      .from(saves)
      .innerJoin(games, eq(games.id, saves.gameId))
      .where(ofYear)
      .orderBy(asc(dayIn(year)), asc(saves.createdAt))
      .limit(1),
    listRatingTiers(db, userId, { span: year, each: SHELF_ROW }),
    unratedOf(db, userId, year),
  ]);

  return {
    year,
    ...numbers,
    before: before.saves > 0 ? before : null,
    byMonth: Array.from({ length: 12 }, (_, i) =>
      Number(months.find((m) => Number(m.month) === i + 1)?.count ?? 0),
    ),
    topGenre: mainGenre(genreRows),
    topPlatform: platformRows[0] ?? null,
    favourite,
    mostPlayed,
    firstGame: first[0] ?? null,
    tiers,
    unrated,
  };
}

/** The people a player follows who have a Wrapped for the year too, the most games first. */
export async function listFollowedYears(
  db: DbOrTx,
  userId: string,
  year: number,
  { limit = 12, safety }: { limit?: number } & SafetyOptions = {},
) {
  const played = sql<number>`count(distinct ${saves.gameId})::int`;
  return db
    .select({
      user: { id: users.id, handle: users.handle, name: users.name, image: users.image },
      games: played,
    })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followedId))
    .innerJoin(saves, eq(saves.userId, users.id))
    .where(
      and(eq(follows.followerId, userId), notBlocked(userId, users.id, { safety }), inSpan(year)),
    )
    .groupBy(users.id)
    .orderBy(desc(played), asc(users.handle))
    .limit(limit);
}

export type FollowedYear = Awaited<ReturnType<typeof listFollowedYears>>[number];

/**
 * The years a player has a Wrapped for, newest first, by the same rule as above and within
 * isWrappedYear, so every link leads to a page.
 */
export async function listWrappedYears(
  db: DbOrTx,
  userId: string,
  today = new Date(),
): Promise<number[]> {
  const months = await listPlayedMonths(db, userId, today);
  return [...new Set(months.map((month) => Number(month.slice(0, 4))))];
}

/**
 * The year to open when none is asked for, of those listWrappedYears gives: the latest, except in
 * January, when it's the one that just ended and not the few days there are of the new one.
 */
export function wrappedYearToShow(years: number[], today = utcDay()): number | undefined {
  const season = wrappedSeason(today);
  return season !== null && years.includes(season) ? season : years[0];
}

/** By this hour (UTC) of 1 January the old year is over everywhere, and it's morning in Europe. */
const YEAR_OVER_AT = 10;
/** It's no longer news after this many days. */
const YEAR_NEWS_DAYS = 14;

/**
 * When a year has ended, tells everyone who has something to look back on in it, once: it's safe
 * to run every hour. Whoever completes their year in those first days hears of it then. Returns
 * how many it told.
 */
export async function tellYearEnded(db: DbOrTx, now = new Date()): Promise<number> {
  const newYear = Date.UTC(now.getUTCFullYear(), 0, 1);
  const from = newYear + YEAR_OVER_AT * 3_600_000;
  if (now.getTime() < from || now.getTime() > from + YEAR_NEWS_DAYS * 86_400_000) return 0;
  // A player has one of these: last year's gives way to it.
  const told = await db.execute(sql`
    insert into ${notifications} (user_id, kind, created_at)
    select ${saves.userId}, 'year', ${now.toISOString()}::timestamptz
      from ${saves}
     where ${inSpan(now.getUTCFullYear() - 1)}
     group by ${saves.userId}
    having count(distinct ${saves.gameId}) >= ${WRAPPED_FROM}
        on conflict on constraint notifications_once do update
       set created_at = excluded.created_at, read_at = null
     where ${notifications.createdAt} < ${new Date(newYear).toISOString()}::timestamptz
    returning ${notifications.userId}`);
  return told.length;
}
