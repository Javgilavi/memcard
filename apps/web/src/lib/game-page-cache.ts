import "server-only";
import { getGameSlug } from "@memcard/core";
import { getDb } from "@memcard/db";
import { dangerouslyDeleteByTag } from "@vercel/functions";
import { after } from "next/server";

/**
 * Signed-out game pages and their light versions (.md, .json) are kept at Vercel's CDN with the
 * tags next.config.ts gives them. What a player takes back must leave those copies too, not wait
 * for them to grow old. Elsewhere there's no CDN and these do nothing.
 */
const purge = (tags: string[]) =>
  after(() =>
    dangerouslyDeleteByTag(tags).catch((error) =>
      console.error("Clearing cached game pages failed:", error),
    ),
  );

/** After a save or review of this game was changed or deleted. */
export async function purgeGamePage(gameId: string) {
  const slug = await getGameSlug(getDb(), gameId);
  if (slug) purge([`game-${slug}`, `game-${slug}.md`, `game-${slug}.json`]);
}

/** After an account was deleted or moderators hid something: it may be on many games' pages. */
export const purgeAllGamePages = () => purge(["game-pages"]);
