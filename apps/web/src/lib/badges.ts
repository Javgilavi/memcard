import "server-only";
import { type BadgeId, tellBadges } from "@memcard/core";
import { getDb } from "@memcard/db";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { after } from "next/server";
import { NEW_BADGES } from "./new-badges";
import { pushNewsAfter } from "./push";
import { socialAvailable } from "./social-availability";

/**
 * Tells a player about the badges they've just earned (core/badges.ts), and returns them. Whatever
 * they did is done: this never fails it.
 */
export async function tellEarned(userId: string): Promise<BadgeId[]> {
  if (!socialAvailable()) return [];
  try {
    const earned = await tellBadges(getDb(), userId);
    if (earned.length > 0) pushNewsAfter();
    return earned;
  } catch (error) {
    console.error("[badges]", error);
    return [];
  }
}

/**
 * The same at the end of an action, before it leads to another page: the bell says so there. It's
 * in the header, which stays from page to page unless something refreshes it.
 */
export async function earnBadges(userId: string) {
  const earned = await tellEarned(userId);
  if (earned.length === 0) return;
  const { cookie, seconds } = NEW_BADGES;
  (await cookies()).set(cookie, earned.join("."), { path: "/", maxAge: seconds, sameSite: "lax" });
  refresh();
}

/** Once the answer is sent, where nothing on the page would show it. */
export function earnBadgesAfter(userId: string) {
  if (socialAvailable()) after(() => tellEarned(userId));
}
