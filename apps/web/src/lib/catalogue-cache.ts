import "server-only";
import { fetchWikipediaIntro } from "@memcard/catalogue";
import {
  type BrowseInput,
  browseGames,
  getGameBySlug,
  getWikidataId,
  listBrowseFilters,
  listFrontPageReviews,
  listNewReleases,
  listRecentShelves,
  listSimilarGames,
  listTopRated,
  popularThisWeek,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { unstable_cache } from "next/cache";
import { socialAvailable } from "./social-availability";

// Catalogue reads shared between visitors. The catalogue changes a few times a
// day (imports) and its listings sort tens of thousands of games, so each
// answer is computed once and kept for a while instead of on every page view.
// Anything about one person (their saves, status, feed) is never cached here.

/**
 * Browse's filter lists (platforms, genres, labels with counts). Counting
 * across the full catalogue takes ~100 ms and the answer barely changes, so
 * it is shared between visitors and refreshed hourly.
 */
export const cachedBrowseFilters = unstable_cache(
  () => listBrowseFilters(getDb()),
  ["browse-filters"],
  { revalidate: 3600 },
);

/**
 * What Wikipedia says about a game without a summary, or null when it has no article. Asked at
 * most every 30 days per game, by the first visitor; a failure isn't kept.
 */
export const cachedWikipediaIntro = unstable_cache(
  async (gameId: string) => {
    const wikidataId = await getWikidataId(getDb(), gameId);
    return wikidataId ? fetchWikipediaIntro(wikidataId) : null;
  },
  ["wikipedia-intro"],
  { revalidate: 30 * 86_400 },
);

/**
 * "More like this" for a game page. Ranking every game that shares a genre
 * costs ~50 ms at full-catalogue size and the answer changes rarely, so each
 * game's list is kept for a day.
 */
export const cachedSimilarGames = unstable_cache(
  (gameId: string) => listSimilarGames(getDb(), gameId, 12),
  ["similar-games"],
  { revalidate: 86_400 },
);

/** One page of Browse (also the "load more" API). Each sort/filter/page is kept 10 minutes. */
export const cachedBrowsePage = unstable_cache(
  (input: BrowseInput) => browseGames(getDb(), input),
  ["browse-page"],
  { revalidate: 600 },
);

/**
 * The home page's game rows: popular this week (all-time when the week is
 * quiet), new releases and top rated. Popularity moves slowly; kept 5 minutes.
 */
export const cachedHomeRows = unstable_cache(
  async () => {
    const db = getDb();
    const [popular, fresh, topRated] = await Promise.all([
      popularThisWeek(db, { limit: 18 }),
      listNewReleases(db, 18),
      listTopRated(db, 18),
    ]);
    return { popular, fresh, topRated };
  },
  ["home-rows-weekly"],
  { revalidate: 300 },
);

/** Tags the visitors' front page sections, so a moderator hiding a review or shelf clears them at once. */
export const FRONT_PAGE_TAG = "front-page-sections";

const visitorSections = unstable_cache(
  async () => {
    const db = getDb();
    const [reviews, shelves] = await Promise.all([
      listFrontPageReviews(db, 6, { safety: socialAvailable() }),
      socialAvailable() ? listRecentShelves(db, 6) : Promise.resolve([]),
    ]);
    return { reviews, shelves };
  },
  ["front-page-sections"],
  { revalidate: 300, tags: [FRONT_PAGE_TAG] },
);

/**
 * The front page's community sections for signed-out visitors: new reviews and
 * shelves people made. The same for everyone, so kept 5 minutes. The cache
 * stores JSON, so dates come back as strings and are turned back into dates.
 */
export async function cachedVisitorSections() {
  const { reviews, shelves } = await visitorSections();
  return {
    reviews: reviews.map((r) => ({ ...r, createdAt: new Date(r.createdAt) })),
    shelves: shelves.map((s) => ({ ...s, updatedAt: new Date(s.updatedAt) })),
  };
}

/**
 * A game page's catalogue data, kept an hour. Its stats (ratings, saves) are
 * left out and read fresh by the page, so a new rating shows at once; so are
 * the row's timestamps, which wouldn't survive the cache as dates.
 */
export const cachedGame = unstable_cache(
  async (slug: string) => {
    const game = await getGameBySlug(getDb(), slug);
    if (!game) return null;
    const { stats: _stats, createdAt: _created, updatedAt: _updated, ...rest } = game;
    return rest;
  },
  ["game-by-slug"],
  { revalidate: 3600 },
);
