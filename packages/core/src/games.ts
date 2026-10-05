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
import { and, asc, desc, eq, getTableColumns, inArray, isNotNull, or, sql } from "drizzle-orm";

export type GameSummary = Pick<
  typeof games.$inferSelect,
  "id" | "slug" | "title" | "coverUrl" | "firstReleasedOn"
> & { steamUrl: string | null; primaryGenre: string | null; goty: boolean };

/** The game's main genre slug (decides its card colour). */
export const primaryGenreSlug = sql<
  string | null
>`(select slug from genres where genres.id = ${games.primaryGenreId})`;

/**
 * The outer game's id, always table-qualified. In a query without joins
 * Drizzle renders `${games.id}` as a bare "id", which inside a subquery binds
 * to the subquery's own table (here tags.id) and silently matches nothing.
 */
export const outerGameId = sql.raw('"games"."id"');

/**
 * The award label. Databases migrated before 0007 still hold one label per
 * year ("goty-2017"); they count as the same label everywhere, so the site
 * looks right whether or not that migration has run yet (Vercel previews
 * share the production database but never migrate it).
 */
export const GOTY_TAG = { slug: "goty", name: "Game of the Year", category: "award" } as const;
const YEARLY_GOTY = /^goty-\d{4}$/;
export const isGotySlug = (slug: string) => slug === GOTY_TAG.slug || YEARLY_GOTY.test(slug);
/** SQL condition on a tags alias `t`. */
export const gotyTagCondition = sql.raw(`(t.slug = 'goty' or t.slug ~ '^goty-[0-9]{4}$')`);

/** Folds yearly award labels into the one label, keeping each label once. */
export function foldGotyTags<T extends { slug: string; name: string; category: string }>(
  rows: T[],
): T[] {
  let seen = false;
  return rows.flatMap((row) => {
    if (!isGotySlug(row.slug)) return [row];
    if (seen) return [];
    seen = true;
    return [{ ...row, ...GOTY_TAG }];
  });
}

/** Whether it won Game of the Year (its card gets the holographic frame). */
export const isGoty = sql<boolean>`exists(
  select 1 from game_tags gt join tags t on t.id = gt.tag_id
  where gt.game_id = ${outerGameId} and ${gotyTagCondition})`;

/**
 * Catalogue listings (browse, search, home rows, suggestions) only show games
 * with cover art. Most of the catalogue comes from Wikidata, and art comes
 * from Steam, so games that aren't on Steam have none. A user's own lists
 * (diary, queue, profile) still show every game they logged.
 */
export const hasCover = isNotNull(games.coverUrl);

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
  >`(select url from game_links where game_id = ${outerGameId} and kind = 'steam')`,
  primaryGenre: primaryGenreSlug,
  goty: isGoty,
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
      .where(
        and(hasCover, or(sql`${lowerTitle} like ${`%${escaped}%`}`, sql`${lowerTitle} % ${q}`)),
      )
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
        and(
          hasCover,
          or(
            row.parentGameId ? eq(games.id, row.parentGameId) : sql`false`,
            eq(games.parentGameId, row.parentGameId ?? row.id),
          ),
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
    tags: foldGotyTags(tagRows),
    primaryGenre: genreRows.find((g) => g.id === row.primaryGenreId)?.slug ?? null,
    goty: tagRows.some((tag) => isGotySlug(tag.slug)),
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
