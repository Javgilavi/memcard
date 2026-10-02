import "server-only";
import {
  type BrowseInput,
  browseGames,
  getGameBySlug,
  listBrowseFilters,
  listNewReleases,
  listPopularGames,
  listSimilarGames,
  listTopRated,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { unstable_cache } from "next/cache";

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

/** The home page's catalogue rows. Popularity moves slowly; kept 10 minutes. */
export const cachedHomeRows = unstable_cache(
  async () => {
    const db = getDb();
    const [popular, fresh, topRated] = await Promise.all([
      listPopularGames(db, 18),
      listNewReleases(db, 18),
      listTopRated(db, 18),
    ]);
    return { popular, fresh, topRated };
  },
  ["home-rows"],
  { revalidate: 600 },
);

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
