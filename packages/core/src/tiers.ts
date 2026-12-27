import type { DbOrTx } from "@memcard/db";
import { games } from "@memcard/db/schema";
import { desc, sql } from "drizzle-orm";
import { lastRatings } from "./compare.ts";
import { type GameSummary, getGamesByIds, summaryColumns } from "./games.ts";
import { ratedIn, type Span } from "./spans.ts";

/** Every game a player has rated, by how much they liked it: each one's last rating counts. */

export interface RatingTier {
  /** 1–10, like every rating. */
  rating: number;
  /** How many games have it. */
  total: number;
  /** The best known of them. */
  games: GameSummary[];
}

/** The ratings a player has given (in a year or a month), the highest first, with the best-known games of each. */
export async function listRatingTiers(
  db: DbOrTx,
  userId: string,
  { each = 24, span }: { each?: number; span?: Span } = {},
): Promise<RatingTier[]> {
  const rated = lastRatings([userId], span ? ratedIn(span) : undefined);
  const rows = await db.execute<{ id: string; rating: number; total: number }>(sql`
    select id, rating, total from (
      select g.id, last.rating, (count(*) over (partition by last.rating))::int as total,
             row_number() over (partition by last.rating order by g.popularity desc, g.id) as place
        from ${rated} last join ${games} g on g.id = last.game_id
    ) ranked
     where place <= ${each}
     order by rating desc, place`);
  const cards = new Map(
    (
      await getGamesByIds(
        db,
        rows.map((row) => row.id),
      )
    ).map((game) => [game.id, game]),
  );
  const tiers = new Map<number, RatingTier>();
  for (const { id, rating, total } of rows) {
    const tier = tiers.get(rating) ?? { rating, total, games: [] };
    const game = cards.get(id);
    if (game) tier.games.push(game);
    tiers.set(rating, tier);
  }
  return [...tiers.values()];
}

/** The games a player gave one rating (1–10), the best known first. */
export async function listGamesRated(
  db: DbOrTx,
  userId: string,
  rating: number,
  { limit = 60, offset = 0 }: { limit?: number; offset?: number } = {},
): Promise<GameSummary[]> {
  return db
    .select(summaryColumns)
    .from(sql`${lastRatings([userId])} last`)
    .innerJoin(games, sql`${games.id} = last.game_id`)
    .where(sql`last.rating = ${rating}`)
    .orderBy(desc(games.popularity), games.id)
    .limit(limit)
    .offset(offset);
}
