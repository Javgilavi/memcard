import "server-only";
import { getPlayTimer, isTracked } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";
import { getViewer } from "./session";
import { socialAvailable } from "./social-availability";

/** Previews don't have the timers' table: they never migrate. */
export const timerAvailable = socialAvailable;

/** What the viewer is playing right now, on the clock they started, or null. Cached per request. */
export const viewerTimer = cache(async () => {
  if (!timerAvailable()) return null;
  const viewer = await getViewer();
  return viewer ? getPlayTimer(getDb(), viewer.id) : null;
});

/** Whether to offer the viewer the clock on a game: none runs, and no account of theirs tracks it. */
export async function canStartTimer(gameId: string) {
  const viewer = await getViewer();
  if (!viewer || !timerAvailable() || (await viewerTimer())) return false;
  return !(await isTracked(getDb(), viewer.id, gameId));
}
