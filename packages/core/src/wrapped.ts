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
import { notBlocked, type SafetyOptions, shownReview } from "./safety.ts";
import { listRatingTiers, type RatingTier } from "./tiers.ts";
import { datedIn, finishedIn, loggedIn, ratedIn, startedIn, yearBounds } from "./years.ts";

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

function firstSessionIn(year: number) {
  const { from, to } = yearBounds(year);
  return sql`(select min(${playSessions.playedOn}) from ${playSessions}
    where ${playSessions.saveId} = ${outerSaveId}
      and ${playSessions.playedOn} >= ${from} and ${playSessions.playedOn} < ${to})`;
}

/** Saves that are in `year` (see above). Range filters, so indexes apply. */
function inYear(year: number): SQL {
  const reviewed = sql`exists (select 1 from ${reviews} where ${reviews.saveId} = ${outerSaveId})`;
  return or(
    datedIn(year),
    sql`${firstSessionIn(year)} is not null`,
    and(loggedIn(year), or(isNotNull(saves.rating), reviewed)),
  ) as SQL;
}

const savesOfYear = (userId: string, year: number) =>
  and(eq(saves.userId, userId), inYear(year)) as SQL;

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

/** From this many games on, a year is worth looking back on. */
export const WRAPPED_FROM = 3;

/** The year people look back on around `today` (YYYY-MM-DD): from December until the end of January. */
export function wrappedSeason(today: string): number | null {
  const year = Number(today.slice(0, 4));
  const month = today.slice(5, 7);
  return month === "12" ? year : month === "01" ? year - 1 : null;
}

interface YearNumbers {
  year: number;
  saves: number;
  games: number;
  finished: number;
  reviews: number;
  rated: number;
  ratingAvg: number | null;
  /** Minutes in play sessions dated that year (any save). */
  minutes: number;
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

/** How many games of each rating the Wrapped page shows before "+12". */
const SHELF_ROW = 47;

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

/** The best known of the year's games that got no rating in it, and how many there are. */
async function unratedOfYear(db: DbOrTx, userId: string, year: number) {
  const ids = db
    .select({ gameId: saves.gameId })
    .from(saves)
    .where(savesOfYear(userId, year))
    .groupBy(saves.gameId)
    // "is not true": without a start date the condition is null, neither true nor false.
    .having(sql`bool_or(${saves.rating} is not null and ${ratedIn(year)}) is not true`);
  const rows = await db
    .select({ ...summaryColumns, total: sql<number>`(count(*) over ())::int` })
    .from(games)
    .where(inArray(games.id, ids))
    .orderBy(desc(games.popularity), games.id)
    .limit(SHELF_ROW);
  return {
    total: rows[0]?.total ?? 0,
    games: rows.map(({ total: _, ...game }) => game),
  };
}

/** Everything the Wrapped page shows. Eleven queries, a few at a time, to leave the pool room. */
export async function getYearInReview(
  db: DbOrTx,
  userId: string,
  year: number,
): Promise<YearInReview> {
  const { from, to } = yearBounds(year);
  const ofYear = savesOfYear(userId, year);
  const day = dayInYear(year);

  const [[row], [before], months, genreRows, platformRows] = await Promise.all([
    totals(db, userId, year),
    totals(db, userId, year - 1),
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
          from ${saves} where ${ofYear} and ${loggedIn(year)}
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
      .where(ofYear)
      .orderBy(asc(day), asc(saves.createdAt))
      .limit(1),
    listRatingTiers(db, userId, { year, each: SHELF_ROW }),
    unratedOfYear(db, userId, year),
  ]);

  return {
    ...summary(year, row),
    before: before && before.saves > 0 ? before : null,
    byMonth: Array.from({ length: 12 }, (_, i) =>
      Number(months.find((m) => Number(m.month) === i + 1)?.count ?? 0),
    ),
    topGenre: mainGenre(genreRows),
    topPlatform: platformRows[0] ?? null,
    favourite: favourite[0] ?? null,
    mostPlayed: mostPlayed[0] && mostPlayed[0].minutes > 0 ? mostPlayed[0] : null,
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
      and(eq(follows.followerId, userId), notBlocked(userId, users.id, { safety }), inYear(year)),
    )
    .groupBy(users.id)
    .orderBy(desc(played), asc(users.handle))
    .limit(limit);
}

export type FollowedYear = Awaited<ReturnType<typeof listFollowedYears>>[number];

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
     where ${inYear(now.getUTCFullYear() - 1)}
     group by ${saves.userId}
    having count(distinct ${saves.gameId}) >= ${WRAPPED_FROM}
        on conflict on constraint notifications_once do update
       set created_at = excluded.created_at, read_at = null
     where ${notifications.createdAt} < ${new Date(newYear).toISOString()}::timestamptz
    returning ${notifications.userId}`);
  return told.length;
}
