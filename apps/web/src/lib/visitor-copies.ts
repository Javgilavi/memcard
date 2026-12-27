import "server-only";
import { type AboutGame, getGameSlug } from "@memcard/core";
import { getDb } from "@memcard/db";
import { dangerouslyDeleteByTag } from "@vercel/functions";
import { after } from "next/server";

/**
 * Signed-out visitors share copies of pages kept at Vercel's CDN for hours, with the tags
 * next.config.ts gives them. So whatever a player adds, changes or takes back, and what a
 * moderator hides, clears the copies that show it: nobody waits for them to grow old. It happens
 * after the answer is sent, so it never holds a player up. Elsewhere there's no CDN and clearing
 * does nothing.
 */
const clear = (tags: () => string[] | Promise<string[]>) =>
  after(async () => {
    // What was taken back would stay for hours otherwise, so it's worth trying again.
    for (const wait of [1_000, 5_000, null]) {
      try {
        return await dangerouslyDeleteByTag(await tags());
      } catch (error) {
        if (wait === null) console.error("Clearing visitors' copies failed:", error);
        else await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
  });

/** The pages that gather what players do: the front page, everyone's shelves and the discussions. */
const GATHERING_PAGES = ["front-page", "shelves", "community"];

/** Share pictures of what players made (lib/share-card.tsx), which the CDN keeps for a day. */
const PLAYER_CARDS = "player-cards";

/**
 * What other sites and programs show of a player (lib/showcase-card.tsx, lib/feed-files.ts): half a
 * day old is fine for what they log.
 */
export const SHOWCASES = "showcases";

/** A game's page and its light versions. */
async function gamePage(about: AboutGame) {
  const slug = await getGameSlug(getDb(), about);
  return slug ? [`game-${slug}`, `game-${slug}.md`, `game-${slug}.json`] : [];
}

/**
 * After a player added or changed something others can see, likes included: a playthrough, a
 * discussion, a shelf. `about` says which game's own page shows it too.
 */
export const clearCopies = (about?: AboutGame) =>
  clear(async () => [...GATHERING_PAGES, ...(about ? await gamePage(about) : [])]);

/** After a playthrough or its review was changed or deleted: its share picture quotes it too. */
export const clearReviewCopies = (about: AboutGame) =>
  clear(async () => [...GATHERING_PAGES, PLAYER_CARDS, ...(await gamePage(about))]);

/**
 * After an account or shelf was deleted, a shelf's name changed or it became private, or a
 * moderator hid something: it may be on many games' pages, so all copies of pages and pictures
 * with players' words go.
 */
export const clearAllCopies = () =>
  clear(() => [...GATHERING_PAGES, PLAYER_CARDS, SHOWCASES, "game-pages"]);
