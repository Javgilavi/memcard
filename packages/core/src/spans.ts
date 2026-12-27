import type { DbOrTx } from "@memcard/db";
import { games, playSessions, reviews, saves } from "@memcard/db/schema";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { summaryColumns } from "./games.ts";
import { shownReview } from "./safety.ts";

// Not exported from index.ts: what Wrapped (wrapped.ts), a month in games (months.ts), yearly goals
// (goals.ts) and rating rows (tiers.ts) share, so that all of them count the same games.

/** A year (2026) or a month of one ("2026-12"). */
export type Span = number | string;

/** The first day of a span, and the first one after it. */
export function boundsOf(span: Span) {
  const [year = 0, month] = String(span).split("-").map(Number);
  const fromTs = new Date(Date.UTC(year, (month ?? 1) - 1, 1));
  const toTs = new Date(month ? Date.UTC(year, month, 1) : Date.UTC(year + 1, 0, 1));
  const day = (date: Date) => date.toISOString().slice(0, 10);
  return { from: day(fromTs), to: day(toTs), fromTs, toTs };
}

/** Saves with a finish date in the span. */
export function finishedIn(span: Span) {
  const { from, to } = boundsOf(span);
  return and(gte(saves.finishedOn, from), lt(saves.finishedOn, to)) as SQL;
}

export function startedIn(span: Span) {
  const { from, to } = boundsOf(span);
  return and(gte(saves.startedOn, from), lt(saves.startedOn, to)) as SQL;
}

/** Finished or started in the span: a game from December to January is in both. */
export function datedIn(span: Span) {
  return or(finishedIn(span), startedIn(span)) as SQL;
}

/** Undated, and logged here in the span (an import's logging date says nothing about when). */
export function loggedIn(span: Span) {
  const { fromTs, toTs } = boundsOf(span);
  return and(
    isNull(saves.finishedOn),
    isNull(saves.startedOn),
    isNull(saves.importedAt),
    gte(saves.createdAt, fromTs),
    lt(saves.createdAt, toTs),
  ) as SQL;
}

/** Where a save's rating belongs: the span it was dated in, or logged in when undated. */
export function ratedIn(span: Span) {
  return or(datedIn(span), loggedIn(span)) as SQL;
}

/** The outer save's id, table-qualified so subqueries can't bind it to their own `id`. */
const outerSaveId = sql.raw('"saves"."id"');

function firstSessionIn(span: Span) {
  const { from, to } = boundsOf(span);
  return sql`(select min(${playSessions.playedOn}) from ${playSessions}
    where ${playSessions.saveId} = ${outerSaveId}
      and ${playSessions.playedOn} >= ${from} and ${playSessions.playedOn} < ${to})`;
}

/** Undated, and logged in the span with a rating or review: that's when the player had it in mind. */
export function judgedIn(span: Span) {
  const reviewed = sql`exists (select 1 from ${reviews} where ${reviews.saveId} = ${outerSaveId})`;
  return and(loggedIn(span), or(isNotNull(saves.rating), reviewed)) as SQL;
}

/**
 * Saves that are in the span: finished, started or played in it (a session dated then, like Steam's
 * daily playtime) or, when they have no dates at all, logged then with a rating or review. So every
 * number of a year or a month agrees, and a bare Steam import (every owned game, undated) counts
 * nowhere until it's played. Range filters, so indexes apply.
 */
export function inSpan(span: Span): SQL {
  return or(datedIn(span), sql`${firstSessionIn(span)} is not null`, judgedIn(span)) as SQL;
}

export const savesIn = (userId: string, span: Span) =>
  and(eq(saves.userId, userId), inSpan(span)) as SQL;

/** When a save happened within the span: finished, else started, else first played, else logged. */
export function dayIn(span: Span) {
  return sql`case when ${finishedIn(span)} then ${saves.finishedOn}
    when ${startedIn(span)} then ${saves.startedOn}
    else coalesce(${firstSessionIn(span)}, (${saves.createdAt} at time zone 'UTC')::date) end`;
}

export interface SpanNumbers {
  saves: number;
  games: number;
  finished: number;
  reviews: number;
  rated: number;
  ratingAvg: number | null;
  /** Minutes in play sessions dated in it (any save). */
  minutes: number;
}

/** What there was in the span, in numbers. */
export async function numbersOf(db: DbOrTx, userId: string, span: Span): Promise<SpanNumbers> {
  const { from, to } = boundsOf(span);
  const [row] = await db
    .select({
      saves: count(),
      games: sql<number>`count(distinct ${saves.gameId})::int`,
      // Games, not saves: a replay finished twice is still one game.
      finished: sql<number>`count(distinct ${saves.gameId}) filter (where ${finishedIn(span)})::int`,
      rated: sql<number>`count(${saves.rating}) filter (where ${ratedIn(span)})::int`,
      ratingAvg: sql<number | null>`(avg(${saves.rating}) filter (where ${ratedIn(span)}))::real`,
      reviews: sql<number>`(count(${reviews.saveId}) filter (where ${shownReview('"reviews"')}))::int`,
      minutes: sql<number>`(select coalesce(sum(ps.minutes), 0)::int
        from ${playSessions} ps join ${saves} s on s.id = ps.save_id
        where s.user_id = ${userId} and ps.played_on >= ${from} and ps.played_on < ${to})`,
    })
    .from(saves)
    .leftJoin(reviews, eq(reviews.saveId, saves.id))
    .where(savesIn(userId, span));
  // Without a group, there's always a row.
  return row as SpanNumbers;
}

/** The highest-rated game of the span (rated saves dated or logged in it). */
export async function favouriteOf(db: DbOrTx, userId: string, span: Span) {
  const [game] = await db
    .select({ ...summaryColumns, rating: sql<number>`${saves.rating}` })
    .from(saves)
    .innerJoin(games, eq(games.id, saves.gameId))
    .where(and(eq(saves.userId, userId), ratedIn(span), isNotNull(saves.rating)))
    .orderBy(desc(saves.rating), desc(dayIn(span)), asc(games.title))
    .limit(1);
  return game ?? null;
}

/** The game with the most hours logged in sessions of the span. */
export async function mostPlayedOf(db: DbOrTx, userId: string, span: Span) {
  const { from, to } = boundsOf(span);
  const [game] = await db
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
    .limit(1);
  return game && game.minutes > 0 ? game : null;
}

/** How many games of each rating a shelf of a year or a month shows before "+12". */
export const SHELF_ROW = 47;

/** The best known of the span's games that got no rating in it, and how many there are. */
export async function unratedOf(db: DbOrTx, userId: string, span: Span) {
  const ids = db
    .select({ gameId: saves.gameId })
    .from(saves)
    .where(savesIn(userId, span))
    .groupBy(saves.gameId)
    // "is not true": without a start date the condition is null, neither true nor false.
    .having(sql`bool_or(${saves.rating} is not null and ${ratedIn(span)}) is not true`);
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
