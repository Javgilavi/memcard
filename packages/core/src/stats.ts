import type { DbOrTx } from "@memcard/db";
import {
  gameGenres,
  gameStats,
  games,
  genres,
  libraryEntries,
  platforms,
  playSessions,
  reviews,
  saves,
  users,
} from "@memcard/db/schema";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { reviewShown, type SafetyOptions, shownReview } from "./safety.ts";
import { listTopSeries } from "./series.ts";
import { listTopStudios } from "./studios.ts";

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
      reviewCount: sql<number>`(count(${reviews.saveId}) filter (where ${shownReview('"reviews"')}))::int`,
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

/**
 * The same for many games in one statement, for bulk writes (imports, a
 * deleted account) against a remote database, where a statement per game
 * would take seconds. Games left with no saves get zeroes.
 */
export async function recomputeGameStatsFor(db: DbOrTx, gameIds: string[]) {
  const ids = [...new Set(gameIds)];
  if (ids.length === 0) return;
  const buckets = sql.join(
    Array.from({ length: 10 }, (_, i) => sql`count(*) filter (where s.rating = ${i + 1})::int`),
    sql`, `,
  );
  const list = sql.join(
    ids.map((id) => sql`(${id}::uuid)`),
    sql`, `,
  );
  await db.execute(sql`
    insert into ${gameStats} (game_id, save_count, rating_count, rating_avg, histogram, review_count, updated_at)
    select ids.id, count(s.id)::int, count(s.rating)::int, avg(s.rating)::real,
           array[${buckets}], (count(r.save_id) filter (where ${shownReview("r")}))::int, now()
      from (values ${list}) as ids(id)
      join ${games} g on g.id = ids.id
      left join ${saves} s on s.game_id = ids.id
      left join ${reviews} r on r.save_id = s.id
     group by ids.id
    on conflict (game_id) do update set
      save_count = excluded.save_count, rating_count = excluded.rating_count,
      rating_avg = excluded.rating_avg, histogram = excluded.histogram,
      review_count = excluded.review_count, updated_at = excluded.updated_at`);
}

/** Recomputes every game that has saves or stats (so a game whose last save went is zeroed). */
export async function recomputeAllGameStats(db: DbOrTx) {
  const rows = await db
    .selectDistinct({ gameId: saves.gameId })
    .from(saves)
    .union(db.select({ gameId: gameStats.gameId }).from(gameStats));
  for (const { gameId } of rows) await recomputeGameStats(db, gameId);
  return rows.length;
}

/**
 * A game's current aggregates, or null before anyone logs it. Game pages cache
 * the rest of the game for a while and read these fresh, so a new rating shows
 * at once.
 */
export async function getGameStats(db: DbOrTx, gameId: string) {
  const [row] = await db.select().from(gameStats).where(eq(gameStats.gameId, gameId));
  return row ?? null;
}

/**
 * The numbers in a profile's header. One query: every profile page shows them
 * next to its own data, and each extra query competes for the same connections.
 */
export async function getUserCounts(db: DbOrTx, userId: string, options: SafetyOptions = {}) {
  const shown = reviewShown(options);
  const [row] = await db
    .select({
      saves: sql<number>`(select count(*)::int from ${saves} where ${saves.userId} = ${userId})`,
      finishedThisYear: sql<number>`(select count(*)::int from ${saves}
        where ${saves.userId} = ${userId} and ${saves.finishedOn} >= date_trunc('year', now()))`,
      queued: sql<number>`(select count(*)::int from ${libraryEntries}
        where ${libraryEntries.userId} = ${userId} and ${libraryEntries.status} = 'queued')`,
      reviews: sql<number>`(select count(*)::int from ${reviews}
        join ${saves} on ${saves.id} = ${reviews.saveId}
        where ${saves.userId} = ${userId}${shown ? sql` and ${shown}` : sql``})`,
    })
    .from(users)
    .where(eq(users.id, userId));
  return row ?? { saves: 0, finishedThisYear: 0, queued: 0, reviews: 0 };
}

/** Everything the personal stats page shows, computed from the user's saves and sessions. */
export async function getUserStats(db: DbOrTx, userId: string) {
  const playedYear = sql<number>`extract(year from coalesce(${saves.finishedOn}, ${saves.startedOn}, ${saves.createdAt}::date))::int`;
  const [totalsRow, minutesRow, byYear, byPlatform, byGenre, bySeries, byStudio, ratings] =
    await Promise.all([
      db
        .select({
          saves: count(),
          finished: sql<number>`count(${saves.finishedOn})::int`,
          rated: count(saves.rating),
          ratingAvg: sql<number | null>`avg(${saves.rating})::real`,
          games: sql<number>`count(distinct ${saves.gameId})::int`,
        })
        .from(saves)
        .where(eq(saves.userId, userId)),
      // Hours: sessions logged by hand or from Riot, plus Steam's lifetime totals
      // (Steam sessions are already inside those totals, so they're left out;
      // so are the apps we don't list, like a wallpaper that ran for 2,000 h).
      db
        .select({
          minutes: sql<number>`(
          coalesce(sum(${playSessions.minutes}) filter (where ${playSessions.source} <> 'steam'), 0)
          + (select coalesce(sum(minutes_total), 0) from playtime_snapshots
              where user_id = ${userId} and game_id is not null)
        )::int`,
          sessions: count(),
        })
        .from(playSessions)
        .innerJoin(saves, eq(saves.id, playSessions.saveId))
        .where(eq(saves.userId, userId)),
      db
        .select({ year: playedYear, count: count() })
        .from(saves)
        // An undated import was played some time before it was imported: it has no year.
        .where(
          and(
            eq(saves.userId, userId),
            sql`not (${saves.importedAt} is not null and ${saves.finishedOn} is null and ${saves.startedOn} is null)`,
          ),
        )
        .groupBy(playedYear)
        .orderBy(asc(playedYear)),
      db
        .select({ name: platforms.name, count: count() })
        .from(saves)
        .innerJoin(platforms, eq(platforms.id, saves.platformId))
        .where(eq(saves.userId, userId))
        .groupBy(platforms.id)
        .orderBy(desc(count()), asc(platforms.name))
        .limit(6),
      db
        .select({ name: genres.name, count: count() })
        .from(saves)
        .innerJoin(gameGenres, eq(gameGenres.gameId, saves.gameId))
        .innerJoin(genres, eq(genres.id, gameGenres.genreId))
        .where(eq(saves.userId, userId))
        .groupBy(genres.id)
        .orderBy(desc(count()), asc(genres.name))
        .limit(8),
      listTopSeries(db, userId),
      listTopStudios(db, userId),
      db
        .select({ rating: saves.rating, count: count() })
        .from(saves)
        .where(sql`${saves.userId} = ${userId} and ${saves.rating} is not null`)
        .groupBy(saves.rating),
    ]);
  const histogram = Array.from(
    { length: 10 },
    (_, i) => ratings.find((r) => r.rating === i + 1)?.count ?? 0,
  );
  return {
    totals: {
      saves: totalsRow[0]?.saves ?? 0,
      games: totalsRow[0]?.games ?? 0,
      finished: totalsRow[0]?.finished ?? 0,
      rated: totalsRow[0]?.rated ?? 0,
      ratingAvg: totalsRow[0]?.ratingAvg ?? null,
      minutes: minutesRow[0]?.minutes ?? 0,
      sessions: minutesRow[0]?.sessions ?? 0,
    },
    byYear,
    byPlatform,
    byGenre,
    bySeries,
    byStudio,
    histogram,
  };
}

export type UserStats = Awaited<ReturnType<typeof getUserStats>>;
