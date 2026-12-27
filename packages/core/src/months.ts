import type { DbOrTx } from "@memcard/db";
import { games, notifications, playSessions, reviews, saves } from "@memcard/db/schema";
import { eq, inArray, sql } from "drizzle-orm";
import { type GameSummary, summaryColumns } from "./games.ts";
import {
  boundsOf,
  favouriteOf,
  inSpan,
  mostPlayedOf,
  numbersOf,
  SHELF_ROW,
  type SpanNumbers,
  unratedOf,
} from "./spans.ts";
import { listRatingTiers, type RatingTier } from "./tiers.ts";

/**
 * A player's month in games: what Wrapped is to a year (wrapped.ts), by the same rules, with a
 * calendar of what they played each day. Months are "YYYY-MM".
 */

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Whether a month can have a page: from 2000, like Wrapped's years, until the one there is now. */
export function isPlayMonth(month: string, today = new Date()) {
  return MONTH.test(month) && month >= "2000-01" && month <= today.toISOString().slice(0, 7);
}

/** The month before one: "2026-12" for "2027-01". */
export const monthBefore = (month: string) =>
  new Date(boundsOf(month).fromTs.getTime() - 1).toISOString().slice(0, 7);

export interface PlayedDay {
  /** YYYY-MM-DD */
  day: string;
  /** The game of the day: the one finished on it, else the one played for longest. */
  game: GameSummary;
  finished: boolean;
  /** Played in all, of every game. */
  minutes: number;
  /** How many games besides that one. */
  others: number;
}

export interface MonthInReview extends SpanNumbers {
  month: string;
  /** The month before, when there is one to compare with. */
  before: SpanNumbers | null;
  /** The days something was played, started or finished on, in order. */
  days: PlayedDay[];
  favourite: (GameSummary & { rating: number }) | null;
  mostPlayed: (GameSummary & { minutes: number }) | null;
  tiers: RatingTier[];
  /** The rest of the month's games: played or finished, not rated in it. */
  unrated: { total: number; games: GameSummary[] };
}

/** What a player did on each day of the month. */
async function daysOf(db: DbOrTx, userId: string, month: string): Promise<PlayedDay[]> {
  const { from, to } = boundsOf(month);
  const rows = await db.execute<{
    day: string;
    gameId: string;
    finished: boolean;
    minutes: number;
    others: number;
  }>(sql`
    select day::text as day, game_id as "gameId", finished, total::int as minutes,
           (games - 1)::int as others
      from (
        select day, game_id, bool_or(finished) as finished,
               sum(sum(minutes)) over (partition by day) as total,
               count(*) over (partition by day) as games,
               row_number() over (partition by day
                 order by bool_or(finished) desc, sum(minutes) desc, max(rating) desc nulls last, game_id
               ) as place
          from (
            select finished_on as day, game_id, true as finished, 0 as minutes, rating
              from ${saves} where user_id = ${userId} and finished_on >= ${from} and finished_on < ${to}
            union all
            select started_on, game_id, false, 0, rating
              from ${saves} where user_id = ${userId} and started_on >= ${from} and started_on < ${to}
            union all
            select ps.played_on, s.game_id, false, coalesce(ps.minutes, 0), s.rating
              from ${playSessions} ps join ${saves} s on s.id = ps.save_id
             where s.user_id = ${userId} and ps.played_on >= ${from} and ps.played_on < ${to}
          ) active
         group by day, game_id
      ) ranked
     where place = 1
     order by day`);
  if (rows.length === 0) return [];
  const ids = [...new Set(rows.map((row) => row.gameId))];
  const cards = await db.select(summaryColumns).from(games).where(inArray(games.id, ids));
  const byId = new Map(cards.map((game) => [game.id, game]));
  return rows.flatMap(({ gameId, ...day }) => {
    const game = byId.get(gameId);
    return game ? [{ ...day, game }] : [];
  });
}

/** The numbers and the calendar only: what Home and a share card need. */
export async function getMonthSummary(db: DbOrTx, userId: string, month: string) {
  const [numbers, days] = await Promise.all([
    numbersOf(db, userId, month),
    daysOf(db, userId, month),
  ]);
  return { month, ...numbers, days };
}

export type MonthSummary = Awaited<ReturnType<typeof getMonthSummary>>;

/** Everything a month's page shows. Eight queries, a few at a time, to leave the pool room. */
export async function getMonthInReview(
  db: DbOrTx,
  userId: string,
  month: string,
): Promise<MonthInReview> {
  const [summary, before] = await Promise.all([
    getMonthSummary(db, userId, month),
    numbersOf(db, userId, monthBefore(month)),
  ]);
  const [favourite, mostPlayed, tiers, unrated] = await Promise.all([
    favouriteOf(db, userId, month),
    mostPlayedOf(db, userId, month),
    listRatingTiers(db, userId, { span: month, each: SHELF_ROW }),
    unratedOf(db, userId, month),
  ]);
  return {
    ...summary,
    before: before.saves > 0 ? before : null,
    favourite,
    mostPlayed,
    tiers,
    unrated,
  };
}

/** The months a player has something in, newest first, by the same rules, so every link leads to a page. */
export async function listPlayedMonths(
  db: DbOrTx,
  userId: string,
  today = new Date(),
): Promise<string[]> {
  const rows = await db.execute<{ month: string }>(sql`
    select to_char(day, 'YYYY-MM') as month from (
      select s.finished_on as day from ${saves} s where s.user_id = ${userId}
      union
      select s.started_on from ${saves} s where s.user_id = ${userId}
      union
      select ps.played_on from ${playSessions} ps join ${saves} s on s.id = ps.save_id
       where s.user_id = ${userId}
      union
      select (s.created_at at time zone 'UTC')::date from ${saves} s
       where s.user_id = ${userId} and s.finished_on is null and s.started_on is null
         and s.imported_at is null
         and (s.rating is not null or exists (select 1 from ${reviews} r where r.save_id = s.id))
    ) active
     where day is not null
     group by month
     order by month desc`);
  return rows.map(({ month }) => month).filter((month) => isPlayMonth(month, today));
}

/** A month is worth looking back on from this many games on, or this many days of the same one. */
const GAMES = 2;
const DAYS = 5;
export const worthLookingBack = ({ games, days }: Pick<MonthSummary, "games" | "days">) =>
  games >= GAMES || days.length >= DAYS;

/** For how many days a month that ended is news. */
const NEWS_DAYS = 7;

/**
 * The month people look back on around `today` (YYYY-MM-DD): the last one, in the first days of the
 * next. Not in January, when the whole year is there to look back on.
 */
export function monthToLookBackOn(today: string): string | null {
  if (today.slice(5, 7) === "01" || Number(today.slice(8, 10)) > NEWS_DAYS) return null;
  return monthBefore(today.slice(0, 7));
}

/** By this hour (UTC) of the first day the old month is over everywhere, and it's morning in Europe. */
const MONTH_OVER_AT = 10;

/**
 * When a month has ended, tells everyone who has something to look back on in it, once: it's safe
 * to run every hour. Returns how many it told.
 */
export async function tellMonthEnded(db: DbOrTx, now = new Date()): Promise<number> {
  const month = monthToLookBackOn(now.toISOString().slice(0, 10));
  if (!month) return 0;
  const { from, to, toTs } = boundsOf(month);
  if (now.getTime() < toTs.getTime() + MONTH_OVER_AT * 3_600_000) return 0;
  // A player has one of these: the last month's gives way to it.
  const told = await db.execute(sql`
    insert into ${notifications} (user_id, kind, created_at)
    select ${saves.userId}, 'month', ${now.toISOString()}::timestamptz
      from ${saves}
     where ${inSpan(month)}
     group by ${saves.userId}
    having count(distinct ${saves.gameId}) >= ${GAMES}
        or (select count(distinct ps.played_on)
              from ${playSessions} ps join ${saves} s on s.id = ps.save_id
             where s.user_id = ${saves.userId}
               and ps.played_on >= ${from} and ps.played_on < ${to}) >= ${DAYS}
        on conflict on constraint notifications_once do update
       set created_at = excluded.created_at, read_at = null
     where ${notifications.createdAt} < ${toTs.toISOString()}::timestamptz
    returning ${notifications.userId}`);
  return told.length;
}
