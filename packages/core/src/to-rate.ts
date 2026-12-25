import type { DbOrTx } from "@memcard/db";
import {
  gameStats,
  games,
  libraryEntries,
  playSessions,
  playtimeSnapshots,
  saves,
} from "@memcard/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { notFound } from "./errors.ts";
import { type GameSummary, summaryColumns } from "./games.ts";
import { assertWithinLimit } from "./limits.ts";
import { recomputeGameStats } from "./stats.ts";
import { parse, ratingSchema } from "./validation.ts";

/**
 * Games a player has played and never rated, to rate one after another. A connected library
 * arrives as hundreds of saves without a rating, and rating them one page at a time is slow; yet a
 * rating is what says most about a player's taste (suggestions.ts).
 */

/** Played less than this, there isn't much to say about a game. */
const LEAST_MINUTES = 60;
/** The same for a game they're still playing, which may be about to get better. */
const LEAST_WHILE_PLAYING = 300;

export interface ToRateOptions {
  /** Ids of games the player doesn't want to rate now, or their first characters. */
  skip?: string[];
}

/** One row per game to rate: `game_id` and the `minutes` we know of, or null. */
function toRate(userId: string, { skip = [] }: ToRateOptions) {
  // They come from a cookie.
  const skipped = skip.filter((id) => /^[0-9a-f-]{6,36}$/.test(id)).map((id) => `${id}%`);
  return sql`(
  with time as (
    select game_id, sum(minutes)::int as minutes from (
      select game_id, minutes_total as minutes from ${playtimeSnapshots}
       where user_id = ${userId} and game_id is not null
      union all
      select s.game_id, ps.minutes from ${playSessions} ps join ${saves} s on s.id = ps.save_id
       where s.user_id = ${userId} and ps.source <> 'steam' and ps.minutes is not null
    ) known group by game_id
  )
  select mine.game_id, time.minutes
    from (
      select game_id from ${libraryEntries}
       where user_id = ${userId} and status in ('finished', 'playing', 'paused', 'dropped')
      union
      select game_id from ${saves} where user_id = ${userId}
    ) mine
    left join ${libraryEntries} le on le.user_id = ${userId} and le.game_id = mine.game_id
    left join time on time.game_id = mine.game_id
   where not exists (select 1 from ${saves} s
           where s.user_id = ${userId} and s.game_id = mine.game_id and s.rating is not null)
     and case when le.status = 'playing' then coalesce(time.minutes, 0) >= ${LEAST_WHILE_PLAYING}
              else coalesce(time.minutes, ${LEAST_MINUTES}) >= ${LEAST_MINUTES} end
     ${skipped.length > 0 ? sql`and mine.game_id::text not like all (${sql.param(skipped)})` : sql``}
)`;
}

export interface GameToRate extends GameSummary {
  /** How long they've played it, as far as we know. */
  minutes: number | null;
}

/**
 * The games to rate, the ones they spent longest on first: those they remember best and that say
 * most about them. `total` counts them all.
 */
export async function listGamesToRate(
  db: DbOrTx,
  userId: string,
  { limit = 40, ...options }: { limit?: number } & ToRateOptions = {},
): Promise<{ games: GameToRate[]; total: number }> {
  const rows = await db
    .select({
      ...summaryColumns,
      minutes: sql<number | null>`waiting.minutes`,
      total: sql<number>`(count(*) over ())::int`,
    })
    .from(sql`${toRate(userId, options)} waiting`)
    .innerJoin(games, sql`${games.id} = waiting.game_id`)
    .leftJoin(gameStats, eq(gameStats.gameId, games.id))
    .orderBy(
      sql`waiting.minutes desc nulls last`,
      sql`${gameStats.saveCount} desc nulls last`,
      games.title,
    )
    .limit(limit);
  return {
    games: rows.map(({ total: _, ...game }) => game),
    total: rows[0]?.total ?? 0,
  };
}

/** How many games a player could rate. */
export async function countGamesToRate(db: DbOrTx, userId: string, options: ToRateOptions = {}) {
  const [row] = await db.execute<{ games: number }>(
    sql`select count(*)::int as games from ${toRate(userId, options)} waiting`,
  );
  return Number(row?.games ?? 0);
}

const rateSchema = z.object({ gameId: z.uuid(), rating: ratingSchema.nullable() });

/**
 * Rates a game a player has played, or takes the rating back (null), and leaves everything else as
 * it is. The rating goes on their latest save of it. A game that only has a status gets a save,
 * marked like an imported one, since they played it some time ago: rating a hundred old games
 * mustn't fill their followers' feeds or this year's numbers. With `played`, so does a game that
 * isn't in their library: rating it is how they say they've played it.
 */
export async function rateGame(
  db: DbOrTx,
  userId: string,
  gameId: string,
  rating: number | null,
  { played = false, now = new Date() }: { played?: boolean; now?: Date } = {},
) {
  const data = parse(rateSchema, { gameId, rating });
  await assertWithinLimit(db, userId, "rate");
  await db.transaction(async (tx) => {
    const mine = and(eq(saves.userId, userId), eq(saves.gameId, data.gameId));
    const [save] = await tx
      .select({ id: saves.id })
      .from(saves)
      .where(mine)
      .orderBy(desc(saves.createdAt), desc(saves.id))
      .limit(1);
    if (save) {
      await tx.update(saves).set({ rating: data.rating }).where(eq(saves.id, save.id));
    } else {
      const [entry] = await tx
        .select({ status: libraryEntries.status })
        .from(libraryEntries)
        .where(and(eq(libraryEntries.userId, userId), eq(libraryEntries.gameId, data.gameId)));
      if (entry ? entry.status === "queued" || entry.status === "wishlist" : !played)
        throw notFound("Game");
      if (data.rating === null) return;
      const [game] = await tx.select({ id: games.id }).from(games).where(eq(games.id, data.gameId));
      if (!game) throw notFound("Game");
      await tx
        .insert(saves)
        .values({ userId, gameId: data.gameId, rating: data.rating, importedAt: now });
    }
    await recomputeGameStats(tx, data.gameId);
  });
}
