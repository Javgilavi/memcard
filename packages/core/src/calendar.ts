import type { DbOrTx } from "@memcard/db";
import { games } from "@memcard/db/schema";
import { and, asc, desc, gt, gte, lt, not, sql } from "drizzle-orm";
import { listed } from "./browse.ts";
import { type GameSummary, hasOnlyYear, presentable, summaryColumns } from "./games.ts";
import { dayAfter } from "./release-dates.ts";

/**
 * The release calendar: what's coming out day by day, the games people wait for most, and what came
 * out in any month of the past. A game known only by its year has no place in a month. Days are
 * YYYY-MM-DD and months YYYY-MM.
 */

/** The month that is `months` after another, or before it if negative. */
export function monthAfter(month: string, months: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 7);
}

/** The first game anyone sold, Computer Space, came out at the end of that year. */
export const FIRST_YEAR = 1971;
const YEARS_AHEAD = 5;

/** A month as an address gives it, or null if it isn't one, or no game could be in it. */
export function parseMonth(text: string, today: string) {
  const isMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(text);
  const year = Number(text.slice(0, 4));
  return isMonth && year >= FIRST_YEAR && year <= Number(today.slice(0, 4)) + YEARS_AHEAD
    ? text
    : null;
}

/** Games Browse shows that came or will come out from one day on, up to the day before another. */
const outFrom = (from: string, before?: string) =>
  and(
    listed,
    presentable,
    not(hasOnlyYear),
    gte(games.firstReleasedOn, from),
    before ? lt(games.firstReleasedOn, before) : undefined,
  );

/** The best-known games of a month, and how many it has in all. */
export async function listMonthReleases(
  db: DbOrTx,
  month: string,
  limit = 60,
): Promise<{ games: GameSummary[]; total: number }> {
  const rows = await db
    .select({ ...summaryColumns, total: sql<number>`(count(*) over ())::int` })
    .from(games)
    .where(outFrom(`${month}-01`, `${monthAfter(month, 1)}-01`))
    .orderBy(desc(games.popularity), asc(games.id))
    .limit(limit);
  return { games: rows.map(({ total: _, ...game }) => game), total: rows[0]?.total ?? 0 };
}

/** What comes out from today on, soonest first. */
export async function listComingUp(db: DbOrTx, today: string, limit = 60): Promise<GameSummary[]> {
  return db
    .select(summaryColumns)
    .from(games)
    .where(outFrom(today))
    .orderBy(asc(games.firstReleasedOn), desc(games.popularity), asc(games.id))
    .limit(limit);
}

/**
 * Still to come, with a day or only a year. "Some day this year" says little once the year is
 * ending, so those are left out in its last two months.
 */
export function stillToCome(today: string) {
  const year = dayAfter(today, 60).slice(0, 4);
  return and(
    gt(games.firstReleasedOn, today),
    sql`not (${hasOnlyYear} and ${games.firstReleasedOn} < ${`${year}-01-01`}::date)`,
  );
}

/** Games Browse shows that are still to come. */
export const toCome = (today: string) => and(listed, presentable, stillToCome(today));

/** The best-known games still to come. */
export async function listMostAwaited(
  db: DbOrTx,
  today: string,
  limit = 12,
): Promise<GameSummary[]> {
  return db
    .select(summaryColumns)
    .from(games)
    .where(toCome(today))
    .orderBy(desc(games.popularity), asc(games.firstReleasedOn), asc(games.id))
    .limit(limit);
}

/** Last month, this one and those to come that have games with a day, and how many each has. */
export async function listCalendarMonths(db: DbOrTx, today: string) {
  const month = sql<string>`to_char(${games.firstReleasedOn}, 'YYYY-MM')`;
  return db
    .select({ month, games: sql<number>`count(*)::int` })
    .from(games)
    .where(outFrom(`${monthAfter(today.slice(0, 7), -1)}-01`))
    .groupBy(sql`1`)
    .orderBy(sql`1`)
    .limit(18);
}
