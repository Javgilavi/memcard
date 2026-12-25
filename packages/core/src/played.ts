import type { DbOrTx } from "@memcard/db";
import { libraryEntries, saves } from "@memcard/db/schema";
import { type SQL, sql } from "drizzle-orm";
import { lastRatings } from "./compare.ts";

/** The games a player has played, a `game_id` each: the ones they logged and the ones whose status says so. */
export const playedGames = (userId: string) => sql`(
  select game_id from ${libraryEntries}
   where user_id = ${userId} and status in ('finished', 'playing', 'paused', 'dropped')
  union
  select game_id from ${saves} where user_id = ${userId})`;

/** How far a player has got with some games, such as a studio's or a shelf's. */
export interface PlayedCount {
  played: number;
  /** The average of their ratings of them (1-10), or null without any. */
  average: number | null;
}

/** `chosen` is a query that gives the ids of the games it's about. */
export async function countPlayed(db: DbOrTx, userId: string, chosen: SQL): Promise<PlayedCount> {
  const [row] = await db.execute<{ played: number; average: number | null }>(sql`
    select count(*)::int as played, avg(last.rating)::real as average
      from ${playedGames(userId)} mine
      left join ${lastRatings([userId])} last on last.game_id = mine.game_id
     where mine.game_id in (${chosen})`);
  return row ?? { played: 0, average: null };
}

/** The same, when what they've played of them is already known, game by game. */
export function summarizePlayed(played: Map<string, number | null>): PlayedCount {
  const ratings = [...played.values()].filter((rating) => rating !== null);
  return {
    played: played.size,
    average: ratings.length > 0 ? ratings.reduce((sum, r) => sum + r, 0) / ratings.length : null,
  };
}

/** Which of these games a player has played, each with their last rating of it, if they gave one. */
export async function listPlayedAmong(
  db: DbOrTx,
  userId: string,
  gameIds: string[],
): Promise<Map<string, number | null>> {
  if (gameIds.length === 0) return new Map();
  const rows = await db.execute<{ id: string; rating: number | null }>(sql`
    select mine.game_id as id, last.rating
      from ${playedGames(userId)} mine
      left join ${lastRatings([userId])} last on last.game_id = mine.game_id
     where mine.game_id = any(${sql.param(gameIds)}::uuid[])`);
  return new Map(rows.map(({ id, rating }) => [id, rating]));
}
