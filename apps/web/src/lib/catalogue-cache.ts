import "server-only";
import { fetchWikipediaIntro } from "@memcard/catalogue";
import {
  type BrowseInput,
  browseGames,
  findSimilar,
  getWikidataId,
  listBrowseFilters,
  listNewReleases,
  listSimilarGames,
  listTopRated,
  popularThisWeek,
} from "@memcard/core";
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
  return unstable_cache(
    (...args: Args) => {
      const answer = read(...args);
      waitUntil(answer.catch(() => {}));
      return answer;
    },
    [key],
    { revalidate: seconds },
  );
}

/**
 * Browse's filter lists (platforms, genres, labels with counts). Counting
 * across the full catalogue takes ~100 ms and the answer barely changes, so
 * it is shared between visitors and refreshed hourly.
 */
export const cachedBrowseFilters = shared(() => listBrowseFilters(getDb()), "browse-filters", 3600);

/** After a failure nobody asks Wikipedia for a while: it may be down, or asking us to slow down. */
let wikipediaRestsUntil = 0;

/**
 * What Wikipedia says about a game without a summary, or null when it has no article. Asked at
 * most every 30 days per game, by the first visitor; a failure isn't kept.
 */
const introByWikidataId = shared(
  async (wikidataId: string) => {
    if (Date.now() < wikipediaRestsUntil) throw new Error("Wikipedia is resting");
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

/**
 * The games most like one, best match first. Finding them takes ~60 ms at full-catalogue size and
 * the answer changes rarely, so it's kept for a day, but only for games someone has logged: game
 * pages show the first ones, and players' suggestions are made of them. Crawlers read the pages of
 * all the others one by one, and Vercel counts every answer kept.
 */
export const keptAlike = shared(
  (gameId: string) => findSimilar(getDb(), gameId),
  "alike-games",
  86_400,
);

/** "You might also like" on a game page. */
export async function similarGames(game: { id: string; stats: { saveCount: number } | null }) {
  const alike = game.stats?.saveCount ? await keptAlike(game.id) : undefined;
  return listSimilarGames(getDb(), game.id, 12, alike);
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

/**
 * The home page's game rows: popular this week (all-time when the week is
 * quiet), new releases and top rated. Popularity moves slowly; kept 5 minutes.
 */
export const cachedHomeRows = shared(
  async () => {
    const db = getDb();
    const [popular, fresh, topRated] = await Promise.all([
      popularThisWeek(db, { limit: 18 }),
      listNewReleases(db, 18),
      listTopRated(db, 18),
    ]);
    return { popular, fresh, topRated };
  },
  "home-rows-weekly",
  300,
);
