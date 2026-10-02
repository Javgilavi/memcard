import type { DbOrTx } from "@memcard/db";
import {
  gameGenres,
  gamePlatforms,
  gameStats,
  games,
  gameTags,
  genres,
  platforms,
  tags,
} from "@memcard/db/schema";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  ne,
  notInArray,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import {
  foldGotyTags,
  type GameSummary,
  GOTY_TAG,
  gotyTagCondition,
  isGotySlug,
  outerGameId,
  summaryColumns,
} from "./games.ts";
import { parse } from "./validation.ts";

/** Kinds that stand on their own in lists; DLC and expansions only appear on their parent's page. */
const LISTED_KINDS = ["main", "remake", "remaster", "port", "bundle", "other"] as const;
const listed = inArray(games.kind, [...LISTED_KINDS]);

export const BROWSE_SORTS = ["popular", "newest", "upcoming", "oldest", "rating", "title"] as const;
export type BrowseSort = (typeof BROWSE_SORTS)[number];

export const browseInputSchema = z.object({
  platform: z.string().max(50).optional(),
  genre: z.string().max(50).optional(),
  /** A label slug, e.g. "open-world" or "goty". */
  tag: z.string().max(50).optional(),
  sort: z.enum(BROWSE_SORTS).default("popular"),
  offset: z.number().int().min(0).max(10_000).default(0),
  limit: z.number().int().min(1).max(60).default(30),
});
export type BrowseInput = z.input<typeof browseInputSchema>;

/**
 * The catalogue, filtered and sorted, one page at a time. Offset paging is
 * fine here: the catalogue changes rarely and pages are small. Returns the
 * offset of the next page, or null at the end.
 */
export async function browseGames(db: DbOrTx, input: BrowseInput = {}) {
  const { platform, genre, tag, sort, offset, limit } = parse(browseInputSchema, input);
  const filters = [listed];
  if (platform) {
    filters.push(
      sql`exists (select 1 from ${gamePlatforms} gp join ${platforms} p on p.id = gp.platform_id
                  where gp.game_id = ${games.id} and p.slug = ${platform})`,
    );
  }
  if (genre) {
    filters.push(
      sql`exists (select 1 from ${gameGenres} gg join ${genres} g on g.id = gg.genre_id
                  where gg.game_id = ${outerGameId} and g.slug = ${genre})`,
    );
  }
  if (tag) {
    const matches = tag === GOTY_TAG.slug ? gotyTagCondition : sql`t.slug = ${tag}`;
    filters.push(
      sql`exists (select 1 from ${gameTags} gt join ${tags} t on t.id = gt.tag_id
                  where gt.game_id = ${outerGameId} and ${matches})`,
    );
  }
  // "Newest" is what's out; "Coming soon" is announced, soonest first.
  if (sort === "newest") filters.push(sql`${games.firstReleasedOn} <= current_date`);
  if (sort === "upcoming") filters.push(sql`${games.firstReleasedOn} > current_date`);
  const order = {
    popular: [desc(sql`coalesce(${gameStats.saveCount}, 0)`), desc(games.popularity)],
    newest: [sql`${games.firstReleasedOn} desc nulls last`, desc(games.popularity)],
    upcoming: [asc(games.firstReleasedOn), desc(games.popularity)],
    oldest: [sql`${games.firstReleasedOn} asc nulls last`, desc(games.popularity)],
    rating: [sql`${gameStats.ratingAvg} desc nulls last`, desc(games.popularity)],
    title: [asc(games.title)],
  }[sort];
  // Games with cover art first in every list. The catalogue includes every
  // known game (Wikidata); those still waiting for art follow after.
  const artFirst = sql`(${games.coverUrl} is null)`;

  const rows = await db
    .select(summaryColumns)
    .from(games)
    .leftJoin(gameStats, eq(gameStats.gameId, games.id))
    .where(and(...filters))
    .orderBy(artFirst, ...order, asc(games.id))
    .limit(limit + 1)
    .offset(offset);
  return {
    games: rows.slice(0, limit),
    nextOffset: rows.length > limit ? offset + limit : null,
  };
}

/** Platforms, genres and labels that have at least one listed game, for browse filters. */
export async function listBrowseFilters(db: DbOrTx) {
  const [platformRows, genreRows, tagRows] = await Promise.all([
    db
      .select({ slug: platforms.slug, name: platforms.name, count: count() })
      .from(platforms)
      .innerJoin(gamePlatforms, eq(gamePlatforms.platformId, platforms.id))
      .innerJoin(games, and(eq(games.id, gamePlatforms.gameId), listed))
      .groupBy(platforms.id)
      .orderBy(desc(count()), asc(platforms.name)),
    db
      .select({ slug: genres.slug, name: genres.name, count: count() })
      .from(genres)
      .innerJoin(gameGenres, eq(gameGenres.genreId, genres.id))
      .innerJoin(games, and(eq(games.id, gameGenres.gameId), listed))
      .groupBy(genres.id)
      .orderBy(desc(count()), asc(genres.name)),
    db
      .select({ slug: tags.slug, name: tags.name, category: tags.category, count: count() })
      .from(tags)
      .innerJoin(gameTags, eq(gameTags.tagId, tags.id))
      .innerJoin(games, and(eq(games.id, gameTags.gameId), listed))
      .groupBy(tags.id)
      .orderBy(asc(tags.category), asc(tags.name)),
  ]);
  // One award entry however the database stores it, counting each winner once.
  const gotyCount = tagRows.filter((t) => isGotySlug(t.slug)).reduce((n, t) => n + t.count, 0);
  const folded = foldGotyTags(tagRows).map((t) =>
    t.slug === GOTY_TAG.slug ? { ...t, count: gotyCount } : t,
  );
  return { platforms: platformRows, genres: genreRows, tags: folded };
}

/** Most logged on our site, then provider popularity for games nobody has logged yet. */
export async function listPopularGames(db: DbOrTx, limit = 12): Promise<GameSummary[]> {
  return (await browseGames(db, { sort: "popular", limit })).games;
}

/** Recent releases, excluding anything dated in the future. */
export async function listNewReleases(db: DbOrTx, limit = 12): Promise<GameSummary[]> {
  return db
    .select(summaryColumns)
    .from(games)
    .where(and(listed, sql`${games.firstReleasedOn} <= current_date`))
    .orderBy(desc(games.firstReleasedOn))
    .limit(limit);
}

/** Highest average rating among games with enough ratings to mean something. */
export async function listTopRated(db: DbOrTx, limit = 12, minRatings = 2): Promise<GameSummary[]> {
  return db
    .select(summaryColumns)
    .from(games)
    .innerJoin(gameStats, eq(gameStats.gameId, games.id))
    .where(and(listed, isNotNull(gameStats.ratingAvg), gte(gameStats.ratingCount, minRatings)))
    .orderBy(desc(gameStats.ratingAvg), desc(gameStats.ratingCount))
    .limit(limit);
}

/** Games sharing the most genres with this one, then by popularity. */
export async function listSimilarGames(
  db: DbOrTx,
  gameId: string,
  limit = 12,
): Promise<GameSummary[]> {
  const theirGenres = db
    .select({ genreId: gameGenres.genreId })
    .from(gameGenres)
    .where(eq(gameGenres.gameId, gameId));
  const shared = count(gameGenres.genreId);
  return db
    .select(summaryColumns)
    .from(games)
    .innerJoin(gameGenres, eq(gameGenres.gameId, games.id))
    .where(
      and(
        listed,
        ne(games.id, gameId),
        // Only games with art: they're shown as cards, and it keeps the
        // candidate set small at full-catalogue size (~28k of ~175k games).
        isNotNull(games.coverUrl),
        inArray(gameGenres.genreId, theirGenres),
        // Editions of the same game are shown separately on the game page.
        notInArray(
          games.id,
          db
            .select({ id: games.id })
            .from(games)
            .where(
              sql`${games.parentGameId} = ${gameId} or ${games.id} = (select parent_game_id from ${games} where id = ${gameId})`,
            ),
        ),
      ),
    )
    .groupBy(games.id)
    .orderBy(desc(shared), desc(games.popularity))
    .limit(limit);
}
