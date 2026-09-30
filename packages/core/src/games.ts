import type { DbOrTx } from "@memcard/db";
import {
  companies,
  gameCompanies,
  gameGenres,
  gamePlatforms,
  gameStats,
  games,
  genres,
  platforms,
} from "@memcard/db/schema";
import { asc, desc, eq, getTableColumns, ilike, inArray, or, sql } from "drizzle-orm";

export type GameSummary = Pick<
  typeof games.$inferSelect,
  "id" | "slug" | "title" | "coverUrl" | "firstReleasedOn"
>;

const summaryColumns = {
  id: games.id,
  slug: games.slug,
  title: games.title,
  coverUrl: games.coverUrl,
  firstReleasedOn: games.firstReleasedOn,
};

/**
 * Typo-tolerant title search. Substring matches rank first, then trigram
 * similarity, then provider popularity.
 */
export async function searchGames(db: DbOrTx, query: string, limit = 10): Promise<GameSummary[]> {
  const q = query.trim().toLowerCase().slice(0, 100);
  if (q.length === 0) return [];
  const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`);
  const lowerTitle = sql`lower(${games.title})`;
  return db
    .select(summaryColumns)
    .from(games)
    .where(or(ilike(games.title, `%${escaped}%`), sql`${lowerTitle} % ${q}`))
    .orderBy(
      desc(sql`${lowerTitle} = ${q}`),
      desc(sql`${lowerTitle} like ${`${escaped}%`}`),
      desc(sql`similarity(${lowerTitle}, ${q})`),
      desc(games.popularity),
    )
    .limit(Math.min(Math.max(limit, 1), 50));
}

export async function getGameBySlug(db: DbOrTx, slug: string) {
  const [row] = await db
    .select({ ...getTableColumns(games), stats: getTableColumns(gameStats) })
    .from(games)
    .leftJoin(gameStats, eq(gameStats.gameId, games.id))
    .where(eq(games.slug, slug))
    .limit(1);
  if (!row) return null;

  const [platformRows, genreRows, companyRows, related] = await Promise.all([
    db
      .select({ id: platforms.id, slug: platforms.slug, name: platforms.name })
      .from(gamePlatforms)
      .innerJoin(platforms, eq(platforms.id, gamePlatforms.platformId))
      .where(eq(gamePlatforms.gameId, row.id))
      .orderBy(asc(platforms.name)),
    db
      .select({ slug: genres.slug, name: genres.name })
      .from(gameGenres)
      .innerJoin(genres, eq(genres.id, gameGenres.genreId))
      .where(eq(gameGenres.gameId, row.id))
      .orderBy(asc(genres.name)),
    db
      .select({ name: companies.name, role: gameCompanies.role })
      .from(gameCompanies)
      .innerJoin(companies, eq(companies.id, gameCompanies.companyId))
      .where(eq(gameCompanies.gameId, row.id))
      .orderBy(asc(companies.name)),
    // Parent game and other editions that share it.
    db
      .select({ ...summaryColumns, kind: games.kind })
      .from(games)
      .where(
        or(
          row.parentGameId ? eq(games.id, row.parentGameId) : sql`false`,
          eq(games.parentGameId, row.parentGameId ?? row.id),
        ),
      )
      .orderBy(asc(games.firstReleasedOn))
      .limit(12),
  ]);

  const { stats, ...game } = row;
  return {
    ...game,
    stats: stats?.gameId ? stats : null,
    platforms: platformRows,
    genres: genreRows,
    developers: companyRows.filter((c) => c.role === "developer").map((c) => c.name),
    publishers: companyRows.filter((c) => c.role === "publisher").map((c) => c.name),
    related: related.filter((g) => g.id !== row.id),
  };
}

export type GameDetail = NonNullable<Awaited<ReturnType<typeof getGameBySlug>>>;

/** Most logged on our site, then provider popularity for games nobody has logged yet. */
export async function listPopularGames(db: DbOrTx, limit = 12): Promise<GameSummary[]> {
  return db
    .select(summaryColumns)
    .from(games)
    .leftJoin(gameStats, eq(gameStats.gameId, games.id))
    .where(eq(games.kind, "main"))
    .orderBy(desc(sql`coalesce(${gameStats.saveCount}, 0)`), desc(games.popularity))
    .limit(limit);
}

export async function getGamesByIds(db: DbOrTx, ids: string[]): Promise<GameSummary[]> {
  if (ids.length === 0) return [];
  return db.select(summaryColumns).from(games).where(inArray(games.id, ids));
}

export async function listPlatformsForGame(db: DbOrTx, gameId: string) {
  return db
    .select({ id: platforms.id, name: platforms.name })
    .from(gamePlatforms)
    .innerJoin(platforms, eq(platforms.id, gamePlatforms.platformId))
    .where(eq(gamePlatforms.gameId, gameId))
    .orderBy(asc(platforms.name));
}
