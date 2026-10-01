import "server-only";
import { listBrowseFilters } from "@memcard/core";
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
