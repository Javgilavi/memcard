import "server-only";
import { gunzipSync, gzipSync } from "node:zlib";
import {
  type BrowseInput,
  browseGames,
  compareWith,
  type FindAlike,
  getDailyPuzzle,
  getWikidataId,
  type KnownGame,
  listBrowseFilters,
  listDailies,
  listGamesLike,
  listKnownGames,
  listMostAwaited,
  listNewReleases,
  listSimilarGames,
  listTopRated,
  popularThisWeek,
  utcDay,
} from "@memcard/core";
import { genreStyle } from "@memcard/core/genres";
import { getDb } from "@memcard/db";
import { waitUntil } from "@vercel/functions";
import { unstable_cache } from "next/cache";

// Catalogue reads shared between visitors. The catalogue changes a few times a
// day (imports) and its listings sort tens of thousands of games, so each
// answer is computed once and kept for a while instead of on every page view.
// Anything about one person (their saves, status, feed) is never cached here.

/**
 * Keeps an answer for some seconds. After that the next visitor still gets the old one at once
 * while a new one is read, often past the end of their request: Vercel would freeze the function
 * halfway and the database connection would time out, so it's asked to wait. Elsewhere that does
 * nothing.
 */
function shared<Args extends unknown[], Result>(
  read: (...args: Args) => Promise<Result>,
  key: string,
  seconds: number,
) {
  const keep = (...args: Args) => {
    const answer = read(...args);
    waitUntil(answer.catch(() => {}));
    return answer;
  };
  // Next names an answer after the text of this function, which every build writes with other
  // letters, and pages and API routes with their own: after a deployment nobody would find what's
  // kept. So it goes by `key` alone: change that when what it reads or its shape changes.
  keep.toString = () => key;
  return unstable_cache(keep, [key], { revalidate: seconds });
}

/**
 * Browse's filter lists (platforms, genres, labels with counts). Counting
 * across the full catalogue takes ~100 ms and the answer barely changes, so
 * it is shared between visitors and refreshed hourly.
 */
export const cachedBrowseFilters = shared(() => listBrowseFilters(getDb()), "browse-filters", 3600);

/** What labels and genres are called, in few words, by the slugs of core's `Likeness` ("genre:indie"). */
export async function traitNames() {
  const { genres, tags } = await cachedBrowseFilters();
  return new Map([
    ...tags.map(({ slug, name }) => [slug, name] as const),
    ...genres.map(({ slug, name }) => [`genre:${slug}`, genreStyle(slug).short || name] as const),
  ]);
}

/** After a failure nobody asks Wikipedia for a while: it may be down, or asking us to slow down. */
let wikipediaRestsUntil = 0;

/**
 * What Wikipedia says about a game without a summary, or null when it has no article. Asked at
 * most every 30 days per game, by the first visitor; a failure isn't kept.
 */
const introByWikidataId = shared(
  async (wikidataId: string) => {
    if (Date.now() < wikipediaRestsUntil) throw new Error("Wikipedia is resting");
    const { fetchWikipediaIntro } = await import("@memcard/catalogue");
    return fetchWikipediaIntro(wikidataId).catch((error) => {
      wikipediaRestsUntil = Date.now() + 10 * 60_000;
      console.warn("Reading a Wikipedia introduction failed; trying again in 10 minutes:", error);
      throw error;
    });
  },
  "wikipedia-intro",
  30 * 86_400,
);

export async function cachedWikipediaIntro(gameId: string) {
  // Read each time: an import may have found the game's id since.
  const wikidataId = await getWikidataId(getDb(), gameId);
  return wikidataId ? introByWikidataId(wikidataId) : null;
}

/** What the best-known games are like, packed: Vercel counts what's kept by its size. */
const keptKnownGames = shared(
  async () => gzipSync(JSON.stringify(await listKnownGames(getDb()))).toString("base64"),
  "known-games-2",
  86_400,
);
const HOUR = 3_600_000;
let comparing:
  | { until: number; known: Promise<KnownGame[]>; findAlike: Promise<FindAlike> }
  | undefined;

/**
 * The best-known games, and what finds the ones like another: for game pages, each player's
 * suggestions and the games a new player starts from. Reading what they're like takes the database
 * a second, so that's kept for a day, and in this server's memory for an hour: from there it's a
 * few milliseconds a game.
 */
export function knownGames() {
  if (!comparing || comparing.until < Date.now()) {
    const known = keptKnownGames().then((packed): KnownGame[] =>
      JSON.parse(gunzipSync(Buffer.from(packed, "base64")).toString()),
    );
    const findAlike = known.then(compareWith);
    // After a failure, the next visitor asks again.
    findAlike.catch(() => {
      comparing = undefined;
    });
    comparing = { until: Date.now() + HOUR, known, findAlike };
  }
  return comparing;
}

export const alikeFinder = () => knownGames().findAlike;

/** The ones like a game for its page, without those it shows already. */
export const similarGames = (gameId: string, without: string[]) =>
  listSimilarGames(getDb(), gameId, { findAlike: alikeFinder(), without });

/** Whether a game is one of the best known, which have a page of the games like them. */
export const isWellKnown = async (gameId: string) =>
  (await knownGames().known).some(({ id }) => id === gameId);

/** The games on that page and what they share with it. Null for those that don't have one. */
export async function gamesLike(gameId: string, without: string[]) {
  const { known, findAlike } = knownGames();
  return listGamesLike(getDb(), gameId, {
    known: await known,
    findAlike: await findAlike,
    without,
  });
}

const keptBrowsePage = shared(
  (input: BrowseInput) => browseGames(getDb(), input),
  "browse-page",
  600,
);

/**
 * One page of Browse (also the "load more" API). The lists people start from, with one filter at
 * most, are kept 10 minutes. Two filters together make thousands of lists hardly anyone opens twice.
 */
export function browsePage(input: BrowseInput) {
  const filters = [input.genre, input.platform, input.tag].filter(Boolean).length;
  return filters > 1 || input.offset ? browseGames(getDb(), input) : keptBrowsePage(input);
}

/** The day's puzzle, its answer included: it doesn't change once its day has started. */
export const cachedDailyPuzzle = shared(
  (day: string) => getDailyPuzzle(getDb(), day),
  "daily-puzzle-2",
  2 * 86_400,
);

/** Every puzzle there has been until a day, for the calendar: it's the same until the next one. */
export const cachedDailies = shared(
  (day: string) => listDailies(getDb(), new Date(day)),
  "daily-calendar",
  2 * 86_400,
);

/**
 * The home page's game rows: popular this week (all-time when the week is
 * quiet), new releases, the most awaited and top rated. Popularity moves
 * slowly; kept 5 minutes.
 */
export const cachedHomeRows = shared(
  async () => {
    const db = getDb();
    const [popular, fresh, coming, topRated] = await Promise.all([
      popularThisWeek(db, { limit: 18 }),
      listNewReleases(db, 18),
      listMostAwaited(db, utcDay(), 12),
      listTopRated(db, 18),
    ]);
    return { popular, fresh, coming, topRated };
  },
  "home-rows-coming",
  300,
);
