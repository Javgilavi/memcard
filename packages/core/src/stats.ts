import type { DbOrTx } from "@memcard/db";
import { gameStats, libraryEntries, reviews, saves } from "@memcard/db/schema";
import { count, eq, sql } from "drizzle-orm";

/**
 * Recomputes one game's aggregates from its saves. Called after every write
 * that can change them, and in bulk by the worker to repair drift.
 */
export async function recomputeGameStats(db: DbOrTx, gameId: string) {
  const [row] = await db
    .select({
      saveCount: count(),
      ratingCount: count(saves.rating),
      ratingAvg: sql<number | null>`avg(${saves.rating})::real`,
      histogram: sql<number[]>`array(
        select count(s2.rating)::int
        from generate_series(1, 10) as bucket
        left join ${saves} s2 on s2.game_id = ${gameId} and s2.rating = bucket
        group by bucket order by bucket
      )`,
      reviewCount: sql<number>`count(${reviews.saveId})::int`,
    })
    .from(saves)
    .leftJoin(reviews, eq(reviews.saveId, saves.id))
    .where(eq(saves.gameId, gameId));

  const values = {
    saveCount: row?.saveCount ?? 0,
    ratingCount: row?.ratingCount ?? 0,
    ratingAvg: row?.ratingAvg ?? null,
    histogram: row?.histogram ?? Array(10).fill(0),
    reviewCount: row?.reviewCount ?? 0,
    updatedAt: new Date(),
  };
  await db
    .insert(gameStats)
    .values({ gameId, ...values })
    .onConflictDoUpdate({ target: gameStats.gameId, set: values });
}

/** Recomputes every game that has at least one save. */
export async function recomputeAllGameStats(db: DbOrTx) {
  const rows = await db.selectDistinct({ gameId: saves.gameId }).from(saves);
  for (const { gameId } of rows) await recomputeGameStats(db, gameId);
  return rows.length;
}

export async function getUserCounts(db: DbOrTx, userId: string) {
  const [savesRow, finishedRow, queuedRow, reviewsRow] = await Promise.all([
    db.select({ n: count() }).from(saves).where(eq(saves.userId, userId)),
    db
      .select({ n: count() })
      .from(saves)
      .where(sql`${saves.userId} = ${userId} and ${saves.finishedOn} >= date_trunc('year', now())`),
    db
      .select({ n: count() })
      .from(libraryEntries)
      .where(sql`${libraryEntries.userId} = ${userId} and ${libraryEntries.status} = 'queued'`),
    db
      .select({ n: count() })
      .from(reviews)
      .innerJoin(saves, eq(saves.id, reviews.saveId))
      .where(eq(saves.userId, userId)),
  ]);
  return {
    saves: savesRow[0]?.n ?? 0,
    finishedThisYear: finishedRow[0]?.n ?? 0,
    queued: queuedRow[0]?.n ?? 0,
    reviews: reviewsRow[0]?.n ?? 0,
  };
}
