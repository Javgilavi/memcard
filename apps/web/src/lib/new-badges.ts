import type { BadgeId } from "@memcard/core";
import { t } from "./i18n";

/**
 * How an action tells the page which badges the player has just earned: a cookie for a minute, since
 * most actions end by leading to another page. The bell, which is on all of them, says it and takes
 * the cookie away (components/layout/bell-link.tsx).
 */
export const NEW_BADGES = { cookie: "memcard-new-badges", seconds: 60 };

/** "New badge: First save", once, or nothing. */
export function takeNewBadges() {
  const start = `${NEW_BADGES.cookie}=`;
  const found = document.cookie.split("; ").find((cookie) => cookie.startsWith(start));
  if (!found) return null;
  // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing in Safari before 18.4
  document.cookie = `${start}; Path=/; Max-Age=0; SameSite=Lax`;
  const badges = found.slice(start.length).split(".") as BadgeId[];
  const names = badges.map((id) => t(`badges.${id}.name`)).join(", ");
  return t(badges.length > 1 ? "badges.newOnes" : "badges.newOne", { names });
}
