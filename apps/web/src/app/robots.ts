import type { MetadataRoute } from "next";
import { AI_ASSISTANTS, BLOCKED_CRAWLERS, LINK_PREVIEWS, SEARCH_ENGINES } from "@/lib/crawlers";
import { absoluteUrl } from "@/lib/site";

// Built per request so the sitemap address matches the deployment serving it.
export const dynamic = "force-dynamic";

const PRIVATE_AND_THIN = [
  "/api/",
  "/settings",
  "/notifications",
  "/next",
  "/for-you",
  "/goals",
  "/playing",
  "/rate",
  "/search",
  "/start",
  "/sign-in",
  "/sign-up",
  "/community/new",
  "/forgot-password",
  "/reset-password",
  "/offline",
  "/browser-check",
  "/media/",
  // The MCP endpoints and the assistant sign-in answer assistants a person connected, not crawlers.
  "/mcp",
  "/connect",
];

/** For crawlers that read the whole site; link previews of them still work. */
const NOT_FOR_CRAWLING = [
  ...PRIVATE_AND_THIN,
  // Filtered and sorted lists of what the plain pages and the sitemap already hold.
  "/games?",
  "/releases?",
  "/shelves?",
  "/community?",
  "/u/*?",
  // A past puzzle's page: the browser asks for the puzzle, so there's nothing to read in it.
  "/daily/20",
  // How a player's taste compares with the reader's, and what they could play together.
  "/u/*/compare",
  "/together",
  // A shelf again, to tick its games.
  "/u/*/shelves/*/played",
  // Twelve a year for each player, each leading to the next: their diary says the same.
  "/u/*/months",
  "/series/*?",
  // They lead from game to game through the whole catalogue: crawlers would read it all, one page
  // at a time, day and night. The sitemap has the games worth reading.
  "/studios/",
  // The share images (every page's `opengraph-image`, the pictures for stories): each one costs
  // about seven times a page to draw, and search results don't show them.
  "/*opengraph-image",
  "/u/*/story",
  "/u/*/card",
  "/saves/*/story",
];

/**
 * The programs that bring players may read every public page (private and thin ones are left out).
 * The rest are asked to keep out of the catalogue, or out altogether (lib/crawlers.ts).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: BLOCKED_CRAWLERS, disallow: "/" },
      { userAgent: [...SEARCH_ENGINES, ...AI_ASSISTANTS], allow: "/", disallow: NOT_FOR_CRAWLING },
      // Link previews need the share images, so they may read them.
      { userAgent: LINK_PREVIEWS, allow: "/", disallow: PRIVATE_AND_THIN },
      {
        userAgent: "*",
        allow: "/",
        // "/games" is the start of "/games-like/" too.
        disallow: [...NOT_FOR_CRAWLING, "/games", "/releases", "/series/"],
      },
    ],
    sitemap: absoluteUrl("/sitemap-index.xml"),
  };
}
