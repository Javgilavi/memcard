import type { DbOrTx } from "@memcard/db";
import { games, genres, platforms, playSessions, reviews, saves } from "@memcard/db/schema";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { type GameSummary, summaryColumns } from "./games.ts";
import { shownReview } from "./safety.ts";

/**
 * A player's year on memcard ("Wrapped"): what they played, finished, loved
 * and spent the most time on.
 *
 * A save is in a year if it was finished or started that year, or played
 * then (a session dated that year, like Steam's daily playtime), or, when it
 * has no dates at all, if it was logged that year with a rating or review. So
 * every number agrees: the games, the hours and "most hours" all come from the
 * same set, and a bare Steam import (every owned game, undated) counts nowhere
 * until it's played: connecting Steam doesn't turn a year into "400 games".
 *
 * Ratings have no date of their own, so the favourite and the average only
 * use saves whose own dates (or, undated, whose logging) fall in the year: an
 * old favourite replayed for an evening doesn't become this year's best.
 * Dates are calendar days; timestamps are read in UTC.
 */

/** The outer save's id, table-qualified so subqueries can't bind it to their own `id`. */
const outerSaveId = sql.raw('"saves"."id"');

function yearBounds(year: number) {
  return {
    from: `${year}-01-01`,
    to: `${year + 1}-01-01`,
    fromTs: new Date(Date.UTC(year, 0, 1)),
    toTs: new Date(Date.UTC(year + 1, 0, 1)),
  };
}

function finishedIn(year: number) {
  const { from, to } = yearBounds(year);
  return and(gte(saves.finishedOn, from), lt(saves.finishedOn, to)) as SQL;
}

function startedIn(year: number) {
  const { from, to } = yearBounds(year);
  return and(gte(saves.startedOn, from), lt(saves.startedOn, to)) as SQL;
}

/** Finished or started in the year: a game from December to January is in both. */
function datedIn(year: number) {
  return or(finishedIn(year), startedIn(year)) as SQL;
}

/** Undated, and logged here in the year (an import's logging date says nothing about the year). */
function loggedIn(year: number) {
  const { fromTs, toTs } = yearBounds(year);
  return and(
    isNull(saves.finishedOn),
    isNull(saves.startedOn),
    isNull(saves.importedAt),
    gte(saves.createdAt, fromTs),
    lt(saves.createdAt, toTs),
  ) as SQL;
}

function firstSessionIn(year: number) {
  const { from, to } = yearBounds(year);
  return sql`(select min(${playSessions.playedOn}) from ${playSessions}
    where ${playSessions.saveId} = ${outerSaveId}
      and ${playSessions.playedOn} >= ${from} and ${playSessions.playedOn} < ${to})`;
}

/** Saves of `userId` that are in `year` (see above). Range filters, so indexes apply. */
function savesOfYear(userId: string, year: number): SQL {
  const reviewed = sql`exists (select 1 from ${reviews} where ${reviews.saveId} = ${outerSaveId})`;
  return and(
    eq(saves.userId, userId),
    or(
      datedIn(year),
      sql`${firstSessionIn(year)} is not null`,
      and(loggedIn(year), or(isNotNull(saves.rating), reviewed)),
    ),
  ) as SQL;
}

/** Where a save's rating belongs: the year it was dated in, or logged in when undated. */
function ratedIn(year: number) {
  return or(datedIn(year), loggedIn(year)) as SQL;
}

/** When a save happened within the year: finished, else started, else first played, else logged. */
function dayInYear(year: number) {
  return sql`case when ${finishedIn(year)} then ${saves.finishedOn}
    when ${startedIn(year)} then ${saves.startedOn}
    else coalesce(${firstSessionIn(year)}, (${saves.createdAt} at time zone 'UTC')::date) end`;
}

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

export interface YearSummary {
  year: number;
  saves: number;
  games: number;
  finished: number;
  reviews: number;
  rated: number;
  ratingAvg: number | null;
  /** Minutes in play sessions dated that year (any save). */
  minutes: number;
  /** Up to 12 games of the year, best rated first, for the cover wall. */
  covers: GameSummary[];
}

export interface YearInReview extends YearSummary {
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
}

function totals(db: DbOrTx, userId: string, year: number) {
  const { from, to } = yearBounds(year);
  return db
    .select({
      saves: count(),
      games: sql<number>`count(distinct ${saves.gameId})::int`,
      // Games, not saves: a replay finished twice is still one game.
      finished: sql<number>`count(distinct ${saves.gameId}) filter (where ${finishedIn(year)})::int`,
      rated: sql<number>`count(${saves.rating}) filter (where ${ratedIn(year)})::int`,
      ratingAvg: sql<number | null>`(avg(${saves.rating}) filter (where ${ratedIn(year)}))::real`,
      reviews: sql<number>`(count(${reviews.saveId}) filter (where ${shownReview('"reviews"')}))::int`,
      minutes: sql<number>`(select coalesce(sum(ps.minutes), 0)::int
        from ${playSessions} ps join ${saves} s on s.id = ps.save_id
        where s.user_id = ${userId} and ps.played_on >= ${from} and ps.played_on < ${to})`,
    })
    .from(saves)
    .leftJoin(reviews, eq(reviews.saveId, saves.id))
    .where(savesOfYear(userId, year));
}

function coverWall(db: DbOrTx, userId: string, year: number) {
  // Each game once, at its best rating that year; then the best 12.
  const best = db
    .selectDistinctOn([saves.gameId], {
      gameId: saves.gameId,
      best: sql<number>`coalesce(${saves.rating}, 0)`.as("best"),
    })
    .from(saves)
    .where(savesOfYear(userId, year))
    .orderBy(saves.gameId, desc(sql`coalesce(${saves.rating}, 0)`))
    .as("best");
  return db
    .select(summaryColumns)
    .from(best)
    .innerJoin(games, eq(games.id, best.gameId))
    .orderBy(desc(best.best), asc(games.title))
    .limit(12);
}

function summary(year: number, row: Awaited<ReturnType<typeof totals>>[number] | undefined) {
  return {
    year,
    saves: row?.saves ?? 0,
    games: row?.games ?? 0,
    finished: row?.finished ?? 0,
    reviews: row?.reviews ?? 0,
    rated: row?.rated ?? 0,
    ratingAvg: row?.ratingAvg ?? null,
    minutes: row?.minutes ?? 0,
  };
}

/** The numbers and covers only: what a share card needs, in two queries. */
export async function getYearSummary(
  db: DbOrTx,
  userId: string,
  year: number,
): Promise<YearSummary> {
  const [[row], covers] = await Promise.all([
    totals(db, userId, year),
    coverWall(db, userId, year),
  ]);
  return { ...summary(year, row), covers };
}

/** Everything the Wrapped page shows. Eight queries, four at a time, to leave the pool room. */
export async function getYearInReview(
  db: DbOrTx,
  userId: string,
  year: number,
): Promise<YearInReview> {
  const { from, to } = yearBounds(year);
  const inYear = savesOfYear(userId, year);
  const day = dayInYear(year);

  const [[row], months, genreRows, platformRows] = await Promise.all([
    totals(db, userId, year),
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
          from ${saves} where ${inYear} and ${loggedIn(year)}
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
      .where(inYear)
      .groupBy(genres.id)
      .orderBy(desc(sql`count(distinct ${saves.gameId})`), asc(genres.name))
      .limit(2),
    db
      .select({ name: platforms.name, count: count() })
      .from(saves)
      .innerJoin(platforms, eq(platforms.id, saves.platformId))
      .where(inYear)
      .groupBy(platforms.id)
      .orderBy(desc(count()), asc(platforms.name))
      .limit(1),
  ]);

  const [favourite, mostPlayed, first, covers] = await Promise.all([
    db
      .select({ ...summaryColumns, rating: sql<number>`${saves.rating}` })
      .from(saves)
      .innerJoin(games, eq(games.id, saves.gameId))
      .where(and(eq(saves.userId, userId), ratedIn(year), isNotNull(saves.rating)))
      .orderBy(desc(saves.rating), desc(day), asc(games.title))
      .limit(1),
    db
      .select({ ...summaryColumns, minutes: sql<number>`sum(${playSessions.minutes})::int` })
      .from(playSessions)
      .innerJoin(saves, eq(saves.id, playSessions.saveId))
      .innerJoin(games, eq(games.id, saves.gameId))
      .where(
        and(
          eq(saves.userId, userId),
          gte(playSessions.playedOn, from),
          lt(playSessions.playedOn, to),
          isNotNull(playSessions.minutes),
        ),
      )
      .groupBy(games.id)
      .orderBy(desc(sql`sum(${playSessions.minutes})`), asc(games.title))
      .limit(1),
    db
      .select(summaryColumns)
      .from(saves)
      .innerJoin(games, eq(games.id, saves.gameId))
      .where(inYear)
      .orderBy(asc(day), asc(saves.createdAt))
      .limit(1),
    coverWall(db, userId, year),
  ]);

  return {
    ...summary(year, row),
    covers,
    byMonth: Array.from({ length: 12 }, (_, i) =>
      Number(months.find((m) => Number(m.month) === i + 1)?.count ?? 0),
    ),
    topGenre: mainGenre(genreRows),
    topPlatform: platformRows[0] ?? null,
    favourite: favourite[0] ?? null,
    mostPlayed: mostPlayed[0] && mostPlayed[0].minutes > 0 ? mostPlayed[0] : null,
    firstGame: first[0] ?? null,
  };
}

/**
 * The years a player has a Wrapped for, newest first, by the same rule as
 * above (finished, started, played, or logged with a rating or review) and within
 * isWrappedYear, so every link leads to a page.
 */
export async function listWrappedYears(
  db: DbOrTx,
  userId: string,
  today = new Date(),
): Promise<number[]> {
  const rows = await db.execute<{ year: number }>(sql`
    select extract(year from s.finished_on)::int as year
      from ${saves} s where s.user_id = ${userId} and s.finished_on is not null
    union
    select extract(year from s.started_on)::int
      from ${saves} s where s.user_id = ${userId} and s.started_on is not null
    union
    select extract(year from ps.played_on)::int
      from ${playSessions} ps join ${saves} s on s.id = ps.save_id
      where s.user_id = ${userId}
    union
    select extract(year from s.created_at at time zone 'UTC')::int
      from ${saves} s
      where s.user_id = ${userId} and s.finished_on is null and s.started_on is null
        and s.imported_at is null
        and (s.rating is not null or exists (select 1 from ${reviews} r where r.save_id = s.id))`);
  return rows
    .map((r) => Number(r.year))
    .filter((y) => isWrappedYear(y, today))
    .sort((a, b) => b - a);
}
