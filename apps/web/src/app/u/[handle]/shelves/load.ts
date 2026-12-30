import { getList, type ListDetail } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { loadProfile } from "../load";

export const shelfPath = (handle: string, listId: string) =>
  `/u/${encodeURIComponent(handle)}/shelves/${listId}`;

/** With fewer games there's little to count. */
const MIN_TO_TICK = 5;

/** Whether others can say how many of its games they've played (shelves/[id]/played). */
export const canBeTicked = (list: Pick<ListDetail, "isPrivate" | "isHidden" | "items">) =>
  !list.isPrivate && !list.isHidden && list.items.length >= MIN_TO_TICK;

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
