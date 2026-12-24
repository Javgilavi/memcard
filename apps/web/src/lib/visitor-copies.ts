import "server-only";
import { getGameSlug } from "@memcard/core";
import { getDb } from "@memcard/db";
import { dangerouslyDeleteByTag } from "@vercel/functions";
import { updateTag } from "next/cache";
import { after } from "next/server";
import { FRONT_PAGE_TAG } from "./catalogue-cache";

/**
 * Signed-out visitors share copies of pages kept at Vercel's CDN, with the tags next.config.ts
 * gives them. What a player changes or takes back, and what a moderator hides, must leave those
 * copies too, not wait for them to grow old. Elsewhere there's no CDN and clearing does nothing.
 *
 * For server actions only (`updateTag`).
 */
const clear = (tags: string[]) =>
  after(() =>
    dangerouslyDeleteByTag(tags).catch((error) =>
      console.error("Clearing visitors' copies failed:", error),
    ),
  );

/** Share pictures of what players made (lib/share-card.tsx), which the CDN keeps for a day. */
const PLAYER_CARDS = "player-cards";

/** The front page keeps its reviews and shelves in the data cache as well: both go. */
function frontPageTags() {
  updateTag(FRONT_PAGE_TAG);
  return ["front-page"];
}

/** A game's page and its light versions. */
async function gameTags(gameId: string) {
  const slug = await getGameSlug(getDb(), gameId);
  return slug ? [`game-${slug}`, `game-${slug}.md`, `game-${slug}.json`] : [];
}

/** After someone logged this game: friends without an account can see it on the game's page at once. */
export async function clearGameCopies(gameId: string) {
  clear(await gameTags(gameId));
}

/** After a save or review of this game was changed or deleted. Its share picture quotes it. */
export async function clearReviewCopies(gameId: string) {
  clear([...(await gameTags(gameId)), ...frontPageTags(), PLAYER_CARDS]);
}

/** After a discussion about this game was changed or deleted: its page, and every list it's in. */
export async function clearDiscussionCopies(gameId: string) {
  clear([...(await gameTags(gameId)), ...frontPageTags(), "community"]);
}

/** After a reply was changed or deleted. */
export const clearReplyCopies = () => clear(["community"]);

/**
 * After an account or shelf was deleted, a shelf became private, or a moderator hid something: it
 * may be on many games' pages, so all copies of pages and pictures with players' words go.
 */
export const clearAllCopies = () =>
  clear([...frontPageTags(), "game-pages", "community", "shelves", PLAYER_CARDS]);
