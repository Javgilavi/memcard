import type { DbOrTx } from "@memcard/db";
import { follows, games, libraryEntries, saves, users, yearGoals } from "@memcard/db/schema";
import { and, asc, countDistinct, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { CoreError } from "./errors.ts";
import { summaryColumns } from "./games.ts";
import { assertWithinLimit } from "./limits.ts";
import { logSave, updateSave } from "./saves.ts";
import { getPlayerToday } from "./session-list.ts";
import { parse } from "./validation.ts";
import { finishedIn, yearBounds } from "./years.ts";

/**
 * How many games a player wants to finish in a year, and how it's going. Public, like the diary.
 *
 * A game counts when a save of it has a finish date in the year, once however often it was finished:
 * the same rule as Wrapped's "finished". Being marked "Finished" doesn't count by itself, because
 * people also mark what they finished years ago; the ones marked during the year without a date are
 * offered to their owner to date (listUndatedFinishes).
 */
export const GOAL_MAX = 999;
/** The year goals began. */
const FIRST_YEAR = 2026;

const DAY = 86_400_000;
const yearOf = (day: string) => Number(day.slice(0, 4));

/** The years a goal can be set for on `today`: this one and, in December, the next. */
export function goalYears(today: string) {
  const year = yearOf(today);
  return today.slice(5, 7) === "12" ? [year, year + 1] : [year];
}

/** Whether a year can have a goal to show: since they began, up to the last one that can be set. */
export function isGoalYear(year: number, today: string) {
  return Number.isInteger(year) && year >= FIRST_YEAR && year <= Math.max(...goalYears(today));
}

export interface GoalProgress {
  year: number;
  target: number;
  finished: number;
}

export interface GoalPace {
  state: "upcoming" | "ahead" | "even" | "behind" | "reached" | "over";
  /** Games ahead of or behind an even pace; past the goal, when it's reached. */
  by: number;
  /** One game every this many days gets there by 31 December. Null when it's too late for one a day. */
  everyDays: number | null;
}

/** How a goal is going on `today`, against finishing its games evenly through the year. */
export function goalPace({ year, target, finished }: GoalProgress, today: string): GoalPace {
  if (finished >= target) return { state: "reached", by: finished - target, everyDays: null };
  const start = Date.UTC(year, 0, 1);
  const days = (Date.UTC(year + 1, 0, 1) - start) / DAY;
  // Whole days gone by, so nothing is expected on 1 January.
  const gone = Math.floor((Date.parse(today) - start) / DAY);
  if (gone >= days) return { state: "over", by: target - finished, everyDays: null };
  const everyDays = Math.floor((days - Math.max(0, gone)) / (target - finished)) || null;
  if (gone < 0) return { state: "upcoming", by: 0, everyDays };
  const by = finished - Math.floor((target * gone) / days);
  return { state: by > 0 ? "ahead" : by < 0 ? "behind" : "even", by: Math.abs(by), everyDays };
}

const goalSchema = z.object({
  target: z
    .number({ error: "Type how many games" })
    .int("Whole games only")
    .min(1, "At least one game")
    .max(GOAL_MAX, `At most ${GOAL_MAX} games`),
});

/** Sets or changes the goal for a year that hasn't ended (goalYears). */
export async function setYearGoal(
  db: DbOrTx,
  userId: string,
  year: number,
  target: number | undefined,
  now = new Date(),
) {
  const data = parse(goalSchema, { target });
  if (!goalYears(await getPlayerToday(db, userId, now)).includes(year))
    throw new CoreError("invalid", "That year's goal can't be changed");
  await assertWithinLimit(db, userId, "profile");
  await db
    .insert(yearGoals)
    .values({ userId, year, target: data.target })
    .onConflictDoUpdate({
      target: [yearGoals.userId, yearGoals.year],
      set: { target: data.target, updatedAt: new Date() },
    });
}

export async function removeYearGoal(db: DbOrTx, userId: string, year: number) {
  await assertWithinLimit(db, userId, "profile");
  await db.delete(yearGoals).where(and(eq(yearGoals.userId, userId), eq(yearGoals.year, year)));
}

// Table-qualified by hand: a query on this table alone would leave plain column names, which the
// subquery would take for its own.
const finishedCount = sql<number>`(select count(distinct s.game_id)::int from ${saves} s
  where s.user_id = "year_goals"."user_id"
    and s.finished_on >= make_date("year_goals"."year", 1, 1)
    and s.finished_on < make_date("year_goals"."year" + 1, 1, 1))`;

const progressColumns = {
  year: yearGoals.year,
  target: yearGoals.target,
  finished: finishedCount,
};

/** In how many years a player finished as many games as they wanted to. */
export async function countGoalsReached(db: DbOrTx, userId: string): Promise<number> {
  const goals = await db
    .select(progressColumns)
    .from(yearGoals)
    .where(eq(yearGoals.userId, userId));
  return goals.filter(({ finished, target }) => finished >= target).length;
}

/** A player's goal for the year and how many games they've finished, or null without a goal. */
export async function getGoalProgress(
  db: DbOrTx,
  userId: string,
  year: number,
): Promise<GoalProgress | null> {
  const [row] = await db
    .select(progressColumns)
    .from(yearGoals)
    .where(and(eq(yearGoals.userId, userId), eq(yearGoals.year, year)));
  return row ?? null;
}

/** Every goal of a player, newest year first. */
export async function listYearGoals(db: DbOrTx, userId: string): Promise<GoalProgress[]> {
  return db
    .select(progressColumns)
    .from(yearGoals)
    .where(eq(yearGoals.userId, userId))
    .orderBy(desc(yearGoals.year));
}

/** The games a player finished in the year, in the order they did; only the last `limit`. */
export async function listFinishedInYear(db: DbOrTx, userId: string, year: number, limit = 60) {
  const first = db
    .select({
      gameId: saves.gameId,
      finishedOn: sql<string>`min(${saves.finishedOn})::text`.as("first_finished_on"),
      loggedAt: sql`min(${saves.createdAt})`.as("first_logged_at"),
    })
    .from(saves)
    .where(and(eq(saves.userId, userId), finishedIn(year)))
    .groupBy(saves.gameId)
    .as("first");
  const rows = await db
    .select({ ...summaryColumns, finishedOn: first.finishedOn })
    .from(first)
    .innerJoin(games, eq(games.id, first.gameId))
    .orderBy(desc(first.finishedOn), desc(first.loggedAt), desc(games.title))
    .limit(limit);
  return rows.reverse();
}

/** How many games a player finished in the year, with or without a goal. */
export async function countFinishedInYear(db: DbOrTx, userId: string, year: number) {
  const [row] = await db
    .select({ games: countDistinct(saves.gameId) })
    .from(saves)
    .where(and(eq(saves.userId, userId), finishedIn(year)));
  return row?.games ?? 0;
}

/**
 * Games a player marked as finished during the year that have no finish date, newest first: they'd
 * count with one. Imported games are left out, since they were finished who knows when.
 */
export async function listUndatedFinishes(db: DbOrTx, userId: string, year: number, limit = 6) {
  const { fromTs, toTs } = yearBounds(year);
  return db
    .select({
      ...summaryColumns,
      markedOn: sql<string>`(${libraryEntries.updatedAt} at time zone 'UTC')::date::text`,
    })
    .from(libraryEntries)
    .innerJoin(games, eq(games.id, libraryEntries.gameId))
    .where(
      and(
        eq(libraryEntries.userId, userId),
        eq(libraryEntries.status, "finished"),
        gte(libraryEntries.updatedAt, fromTs),
        lt(libraryEntries.updatedAt, toTs),
        sql`not exists (select 1 from ${saves} s where s.user_id = ${libraryEntries.userId}
          and s.game_id = ${libraryEntries.gameId}
          and (s.finished_on is not null or s.imported_at is not null))`,
      ),
    )
    .orderBy(desc(libraryEntries.updatedAt), asc(games.title))
    .limit(limit);
}

/** Says when a game was finished: on the player's latest save of it, or on a new one without any. */
export async function setFinishDate(
  db: DbOrTx,
  userId: string,
  gameId: string,
  finishedOn: string | undefined,
) {
  if (!finishedOn) throw new CoreError("invalid", "Choose a day");
  const [save] = await db
    .select({ id: saves.id })
    .from(saves)
    .where(and(eq(saves.userId, userId), eq(saves.gameId, gameId), isNull(saves.finishedOn)))
    .orderBy(desc(saves.createdAt))
    .limit(1);
  if (save) return updateSave(db, userId, save.id, { finishedOn, status: "finished" });
  const { news } = await logSave(db, userId, { gameId, finishedOn });
  return { gameId, news };
}

/** The goals for a year of the people a player follows, the closest to reached first. */
export async function listFollowedGoals(db: DbOrTx, userId: string, year: number, limit = 12) {
  return db
    .select({
      ...progressColumns,
      user: { id: users.id, handle: users.handle, name: users.name, image: users.image },
    })
    .from(follows)
    .innerJoin(yearGoals, and(eq(yearGoals.userId, follows.followedId), eq(yearGoals.year, year)))
    .innerJoin(users, eq(users.id, follows.followedId))
    .where(eq(follows.followerId, userId))
    .orderBy(desc(sql`${finishedCount}::real / ${yearGoals.target}`), asc(users.handle))
    .limit(limit);
}

export type FollowedGoal = Awaited<ReturnType<typeof listFollowedGoals>>[number];
