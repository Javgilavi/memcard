import { getProfileByHandle, getUserCounts, listLovedBy } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";
import { socialAvailable } from "@/lib/social-availability";

/** Profile lookup shared by the layout and pages within one request. */
export const loadProfile = cache((handle: string) =>
  getProfileByHandle(getDb(), decodeURIComponent(handle)),
);

/** Four games that say something about a player's taste: the ones they rated best, or their Slots. */
export async function loadFavourites(
  profile: NonNullable<Awaited<ReturnType<typeof loadProfile>>>,
) {
  const loved = await listLovedBy(getDb(), profile.id, { limit: 4 });
  return loved.length > 0 ? loved.map(({ game }) => game) : profile.slots;
}

/** A profile's header counts, shared by the layout, the page's description and its share card. */
export const loadCounts = cache((userId: string) =>
  getUserCounts(getDb(), userId, { safety: socialAvailable() }),
);
