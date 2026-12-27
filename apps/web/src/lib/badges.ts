import "server-only";
import { tellBadges } from "@memcard/core";
import { getDb } from "@memcard/db";
import { refresh } from "next/cache";
import { after } from "next/server";
import { pushNewsAfter } from "./push";
import { socialAvailable } from "./social-availability";

/**
 * Tells a player about the badges they've just earned (core/badges.ts), and says whether there were
 * any. Whatever they did is done: this never fails it.
 */
export async function tellEarned(userId: string) {
  if (!socialAvailable()) return false;
  try {
    const earned = await tellBadges(getDb(), userId);
    if (earned.length > 0) pushNewsAfter();
    return earned.length > 0;
  } catch (error) {
    console.error("[badges]", error);
    return false;
  }
}

/**
 * The same at the end of an action, before it leads to another page: the bell says so there. It's
 * in the header, which stays from page to page unless something refreshes it.
 */
export async function earnBadges(userId: string) {
  if (await tellEarned(userId)) refresh();
}

/** Once the answer is sent, where nothing on the page would show it. */
export function earnBadgesAfter(userId: string) {
  if (socialAvailable()) after(() => tellEarned(userId));
}
