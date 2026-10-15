import { getList } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";
import { socialAvailable } from "@/lib/social-availability";
import { loadProfile } from "../load";

/**
 * A list, shared by its page, metadata and share card within one request.
 * Null if it doesn't exist, isn't this profile's, or lists aren't available
 * (previews: no migration).
 */
export const loadList = cache(async (handle: string, listId: string) => {
  if (!socialAvailable()) return null;
  const [profile, list] = await Promise.all([loadProfile(handle), getList(getDb(), listId)]);
  if (!profile || !list || list.owner.id !== profile.id) return null;
  return { profile, list };
});
