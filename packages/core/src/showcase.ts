import type { DbOrTx } from "@memcard/db";
import { games, saves } from "@memcard/db/schema";
import { countDistinct, desc, eq, isNotNull, sql } from "drizzle-orm";
import { summaryColumns } from "./games.ts";
import { countFinishedInYear } from "./goals.ts";

/** The outer save's id, table-qualified so the subquery can't bind it to its own `id`. */
const outerSaveId = sql.raw('"saves"."id"');

/**
 * The last day a save was played, as far as anyone knows: dated, with a session, or else the day it
 * was logged. An import's logging date says nothing about when.
 */
const lastDay = sql<string | null>`coalesce(
  greatest(${saves.finishedOn}, ${saves.startedOn},
    (select max(ps.played_on) from play_sessions ps where ps.save_id = ${outerSaveId})),
  case when ${saves.importedAt} is null then (${saves.createdAt} at time zone 'UTC')::date end)`;

/**
 * What a player's picture on other sites shows: how much they've played, and the games they played
 * last that have a cover, each once, with the rating of that time.
 */
export async function getShowcase(db: DbOrTx, userId: string, year: number, covers = 4) {
  const plays = db
    .selectDistinctOn([saves.gameId], {
      gameId: saves.gameId,
      rating: saves.rating,
      day: lastDay.as("day"),
      loggedAt: saves.createdAt,
    })
    .from(saves)
    .where(eq(saves.userId, userId))
    .orderBy(saves.gameId, sql`"day" desc nulls last`, desc(saves.createdAt))
    .as("plays");
  const [[counted], finishedThisYear, latest] = await Promise.all([
    db
      .select({ games: countDistinct(saves.gameId) })
      .from(saves)
      .where(eq(saves.userId, userId)),
    countFinishedInYear(db, userId, year),
    db
      .select({ ...summaryColumns, rating: plays.rating })
      .from(plays)
      .innerJoin(games, eq(games.id, plays.gameId))
      .where(isNotNull(games.coverUrl))
      .orderBy(sql`${plays.day} desc nulls last`, desc(plays.loggedAt))
      .limit(covers),
  ]);
  return { games: counted?.games ?? 0, finishedThisYear, latest };
}
