import "server-only";
import { listBrowseFilters, listSimilarGames } from "@memcard/core";
import { getDb } from "@memcard/db";
import { unstable_cache } from "next/cache";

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
