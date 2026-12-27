import type { DbOrTx } from "@memcard/db";
import {
  companies,
  gameCompanies,
  gameExternalIds,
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
import { type GameLink, readLink, steamPage } from "./game-link.ts";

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
 * What catalogue listings (browse, home rows, suggestions, the calendar) show: games with cover
 * art, and the famous ones without. Most of the catalogue comes from Wikidata and art comes from
 * Steam, so what never was on Steam has none: Tetris, the Game Boy, nearly every phone game. Those
 * with articles in about 15 languages (36 points, `popularityOf` in the Wikidata provider) are worth
 * a place with a scene of their genre (`sceneFor`); the other hundred thousand would bury the rest.
 * A user's own lists (diary, queue, profile) and search leave nothing out.
 *
 * Written out, not as a parameter: the index `games_released_idx` is on these games only.
 */
export const presentable = sql`(${games.coverUrl} is not null or ${games.popularity} >= 36)`;

/** Its date only says the year: `onlyYear` in release-dates.ts, for queries. */
export const hasOnlyYear = sql`to_char(${games.firstReleasedOn}, 'MM-DD') in ('01-01', '12-31')`;

/** It's out for certain: `surelyOut` in release-dates.ts, for queries. */
export const isOut = sql`(${games.firstReleasedOn} <= current_date
  and not (${hasOnlyYear} and ${games.firstReleasedOn} > current_date - interval '1 year'))`;

/** A game and its editions share a family: the id of the one they're editions of. */
export const family = sql`coalesce(${games.parentGameId}, ${games.id})`;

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

const ACCENTED = "áàâäãåāăąéèêëēėęěíìîïīįóòôöõøōőúùûüūůűñńçćčýÿšśžźżłđ";
const PLAIN = "aaaaaaaaaeeeeeeeeiiiiiioooooooouuuuuuunncccyysszzzld";
const FOLD = new Map([...ACCENTED].map((c, i) => [c, PLAIN[i] as string]));

/**
 * A title or query as search compares it: the same folding as the SQL
 * function memcard_search_text() (migration 0018), which indexes titles.
 * Lower case, common accents made plain, apostrophes dropped, other
 * punctuation and ™ ® © made spaces. A test keeps the two in step.
 */
export function normalizeSearchText(text: string) {
  return [...text.toLowerCase()]
    .map((c) => FOLD.get(c) ?? c)
    .join("")
    .replace(/['’‘`´]/g, "")
    .replace(/[!-/:-@[-`{-~“”–—―‐‑‒…·™®©]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// The same expression as games_search_trgm_idx, so the index applies.
export const searchText = sql`memcard_search_text(${games.title})`;
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Title search over the whole catalogue, games without cover art included
 * (they used to be hidden, and with them whole series that only appear on
 * consoles). Words match in any order, ignoring case, accents and
 * punctuation; a misspelled query still finds close titles. A link to a
 * game's page on Steam finds that game, and any other what its address says.
 *
 * Order: the exact title; then games containing every word, ahead of those
 * that only look similar (those by how close they are); main games before
 * DLC and editions; games that lists show; titles that start with the query; then
 * popularity.
 */
export async function searchGames(db: DbOrTx, query: string, limit = 10): Promise<GameSummary[]> {
  const link = readLink(query);
  if (link?.steamId) {
    const [game] = await db
      .select(summaryColumns)
      .from(games)
      .where(
        sql`${games.id} in (select game_id from ${gameLinks}
             where kind = 'steam' and url = ${steamPage(link.steamId)})`,
      )
      .limit(1);
    if (game) return [game];
  }
  const text = normalizeSearchText((link?.words ?? query).slice(0, 100));
  if (text.length === 0) return [];
  const max = Math.min(Math.max(limit, 1), 50);
  const words = [...new Set(text.split(" "))].slice(0, 8);
  // Long words match anywhere ("zelda" in "the legend of zelda"); one- or two-letter words
  // must start a word ("x" finds "Final Fantasy X", not every title with an x in it), which
  // also lets the trigram index find them.
  const allWords = and(
    ...words.map((w) =>
      w.length >= 3
        ? sql`${searchText} like ${`%${escapeLike(w)}%`}`
        : sql`(${searchText} like ${`${escapeLike(w)}%`} or ${searchText} like ${`% ${escapeLike(w)}%`})`,
    ),
  );
  const tail = [
    desc(sql`${games.kind} = 'main'`),
    desc(presentable),
    desc(sql`${searchText} like ${`${escapeLike(text)}%`}`),
    desc(games.popularity),
    asc(games.title),
  ];
  const found = await db
    .select(summaryColumns)
    .from(games)
    .where(allWords)
    .orderBy(desc(sql`${searchText} = ${text}`), ...tail)
    .limit(max);
  // Only when the words alone don't fill the page: titles close in spelling to the query or
  // to part of them ("holow knigt"). Fuzzy matching compares many more titles, so it waits.
  if (found.length === max || !words.some((w) => w.length >= 3)) return found;
  const similar = await db
    .select(summaryColumns)
    .from(games)
    .where(and(sql`${searchText} %> ${text}`, sql`not (${allWords})`))
    .orderBy(desc(sql`word_similarity(${text}, ${searchText})`), ...tail)
    .limit(max - found.length);
  return [...found, ...similar];
}

/** Which of the games found for a link is the one it leads to, when there's no doubt. */
export function linkedGame({ steamId, words }: GameLink, found: GameSummary[]) {
  const itself = steamId && found.find((game) => game.steamUrl === steamPage(steamId));
  if (itself) return itself;
  const name = normalizeSearchText(words);
  const called = found.filter((game) => normalizeSearchText(game.title) === name);
  return called.length === 1 ? called[0] : undefined;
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
      .select({ slug: companies.slug, name: companies.name, role: gameCompanies.role })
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
          presentable,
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
  const studios = (role: "developer" | "publisher") =>
    companyRows.flatMap(({ role: as, ...studio }) => (as === role ? [studio] : []));
  return {
    ...game,
    stats: stats?.gameId ? stats : null,
    platforms: platformRows,
    genres: genreRows,
    developers: studios("developer"),
    publishers: studios("publisher"),
    related: related.filter((g) => g.id !== row.id),
    links,
    tags: foldGotyTags(tagRows),
    primaryGenre: genreRows.find((g) => g.id === row.primaryGenreId)?.slug ?? null,
    goty: tagRows.some((tag) => isGotySlug(tag.slug)),
  };
}

/** Something public and the game it's about: the game itself, a review of it (by its save) or a discussion. */
export type AboutGame = { gameId: string } | { saveId: string } | { threadId: string };

/** The end of that game's address, or null when it's gone. */
export async function getGameSlug(db: DbOrTx, about: AboutGame) {
  const id =
    "gameId" in about
      ? sql`${about.gameId}`
      : "saveId" in about
        ? sql`(select game_id from saves where id = ${about.saveId})`
        : sql`(select game_id from community_threads where id = ${about.threadId})`;
  const [row] = await db.select({ slug: games.slug }).from(games).where(eq(games.id, id));
  return row?.slug ?? null;
}

/** The game's Wikidata id (Q…), or null: where to look for its Wikipedia article. */
export async function getWikidataId(db: DbOrTx, gameId: string) {
  const [row] = await db
    .select({ id: gameExternalIds.externalId })
    .from(gameExternalIds)
    .where(and(eq(gameExternalIds.gameId, gameId), eq(gameExternalIds.provider, "wikidata")))
    .orderBy(asc(gameExternalIds.externalId))
    .limit(1);
  return row?.id ?? null;
}

export type GameDetail = NonNullable<Awaited<ReturnType<typeof getGameBySlug>>>;

/** Only what its card needs, by the last part of its address, or null when there's no such game. */
export async function getGameCard(db: DbOrTx, slug: string): Promise<GameSummary | null> {
  const [game] = await db.select(summaryColumns).from(games).where(eq(games.slug, slug));
  return game ?? null;
}

/** What their cards need, in no order: `getGamesInOrder` keeps the one asked for. */
export async function getGamesByIds(db: DbOrTx, ids: string[]): Promise<GameSummary[]> {
  if (ids.length === 0) return [];
  return db.select(summaryColumns).from(games).where(inArray(games.id, ids));
}

/** The same, in the order asked for; the ones no longer in the catalogue are left out. */
export async function getGamesInOrder(db: DbOrTx, ids: string[]): Promise<GameSummary[]> {
  const byId = new Map((await getGamesByIds(db, ids)).map((game) => [game.id, game]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function listPlatformsForGame(db: DbOrTx, gameId: string) {
  return db
    .select({ id: platforms.id, name: platforms.name })
    .from(gamePlatforms)
    .innerJoin(platforms, eq(platforms.id, gamePlatforms.platformId))
    .where(eq(gamePlatforms.gameId, gameId))
    .orderBy(asc(platforms.name));
}
