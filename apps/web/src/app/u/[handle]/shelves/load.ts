import { getList } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { loadProfile } from "../load";

/**
 * A list, shared by its page, metadata and share card within one request.
 * Null if it doesn't exist, isn't this profile's, is private or hidden by moderators
 * and the viewer isn't its owner, or lists aren't available (previews: no migration).
 */
export const loadList = cache(async (handle: string, listId: string) => {
  if (!socialAvailable()) return null;
  const viewer = await getViewer();
  const [profile, list] = await Promise.all([
    loadProfile(handle),
    getList(getDb(), listId, viewer?.id),
  ]);
  if (!profile || !list || list.owner.id !== profile.id) return null;
  return { profile, list };
});
