import type { DbOrTx } from "@memcard/db";
import {
  companies,
  gameCompanies,
  gameGenres,
  gameLinks,
  gamePlatforms,
  gameStats,
  games,
  gameTags,
  genres,
  platforms,
  tags,
} from "@memcard/db/schema";
import { asc, desc, eq, getTableColumns, inArray, or, sql } from "drizzle-orm";

export type GameSummary = Pick<
  typeof games.$inferSelect,
  "id" | "slug" | "title" | "coverUrl" | "firstReleasedOn"
> & { steamUrl: string | null; primaryGenre: string | null; gotyYear: number | null };

/** The game's main genre slug (decides its card colour). */
export const primaryGenreSlug = sql<
  string | null
>`(select slug from genres where genres.id = ${games.primaryGenreId})`;

/** The year it won Game of the Year, if it did (its card gets the holographic frame). */
export const gotyYear = sql<number | null>`(
  select substring(t.slug from 6)::int from game_tags gt join tags t on t.id = gt.tag_id
  where gt.game_id = ${games.id} and t.category = 'award' and t.slug like 'goty-%'
  order by t.slug limit 1)`;

/** Columns every game card needs. Shared by all listing queries. */
export const summaryColumns = {
  id: games.id,
  slug: games.slug,
  title: games.title,
  coverUrl: games.coverUrl,
  firstReleasedOn: games.firstReleasedOn,
  // One primary-key lookup per row; cheap, and saves a join in every listing.
  steamUrl: sql<
    string | null
  >`(select url from game_links where game_id = ${games.id} and kind = 'steam')`,
  primaryGenre: primaryGenreSlug,
  gotyYear,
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
  return (
    db
      .select(summaryColumns)
      .from(games)
      // lower(title) like … (not ilike) so both conditions use the trigram index on
      // lower(title); with ilike Postgres reads every game (300 ms at 170k games).
      .where(or(sql`${lowerTitle} like ${`%${escaped}%`}`, sql`${lowerTitle} % ${q}`))
      .orderBy(
        desc(sql`${lowerTitle} = ${q}`),
        desc(sql`${lowerTitle} like ${`${escaped}%`}`),
        desc(sql`similarity(${lowerTitle}, ${q})`),
        desc(games.popularity),
      )
      .limit(Math.min(Math.max(limit, 1), 50))
  );
}

export async function getGameBySlug(db: DbOrTx, slug: string) {
  const [row] = await db
    .select({ ...getTableColumns(games), stats: getTableColumns(gameStats) })
    .from(games)
    .leftJoin(gameStats, eq(gameStats.gameId, games.id))
    .where(eq(games.slug, slug))
    .limit(1);
  if (!row) return null;

  const [platformRows, genreRows, companyRows, related, links, tagRows] = await Promise.all([
    db
      .select({ id: platforms.id, slug: platforms.slug, name: platforms.name })
      .from(gamePlatforms)
      .innerJoin(platforms, eq(platforms.id, gamePlatforms.platformId))
      .where(eq(gamePlatforms.gameId, row.id))
      .orderBy(asc(platforms.name)),
    db
      .select({ id: genres.id, slug: genres.slug, name: genres.name })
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
    db
      .select({ kind: gameLinks.kind, url: gameLinks.url })
      .from(gameLinks)
      .where(eq(gameLinks.gameId, row.id)),
    db
      .select({ slug: tags.slug, name: tags.name, category: tags.category })
      .from(gameTags)
      .innerJoin(tags, eq(tags.id, gameTags.tagId))
      .where(eq(gameTags.gameId, row.id))
      .orderBy(asc(tags.category), asc(tags.name)),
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
    links,
    tags: tagRows,
    primaryGenre: genreRows.find((g) => g.id === row.primaryGenreId)?.slug ?? null,
    gotyYear: gotyYearFrom(tagRows),
  };
}

export type GameDetail = NonNullable<Awaited<ReturnType<typeof getGameBySlug>>>;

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

/** Reads the award year from a game's labels ("goty-2017" → 2017). */
export function gotyYearFrom(labels: { slug: string; category: string }[]): number | null {
  const award = labels.find((t) => t.category === "award" && t.slug.startsWith("goty-"));
  return award ? Number(award.slug.slice(5)) : null;
}
