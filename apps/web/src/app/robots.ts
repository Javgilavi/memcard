import type { MetadataRoute } from "next";
import { AI_ASSISTANTS, BLOCKED_CRAWLERS } from "@/lib/crawlers";
import { absoluteUrl } from "@/lib/site";

// Built per request so the sitemap address matches the deployment serving it.
export const dynamic = "force-dynamic";

/** The apps that fetch a link's share image to show a preview when someone posts it. */
const LINK_PREVIEWS = [
  "facebookexternalhit",
  "Facebot",
  "Twitterbot",
  "LinkedInBot",
  "Slackbot",
  "Slackbot-LinkExpanding",
  "Discordbot",
  "TelegramBot",
  "WhatsApp",
  "redditbot",
  "Pinterestbot",
  "Embedly",
];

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
  // How a player's taste compares with the reader's, and what they could play together.
  "/u/*/compare",
  "/together",
  // They lead from game to game through the whole catalogue: crawlers would read it all, one page
  // at a time, day and night. The sitemap has the games worth reading.
  "/series/",
  "/studios/",
  // The share images (every page's `opengraph-image`, a year's picture for stories): each one costs
  // about seven times a page to draw, and search results don't show them.
  "/*opengraph-image",
  "/u/*/story",
];

/** Search engines may read every public page; private and thin pages are left out. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // Crawlers that train AI models or sell SEO data: they read thousands of pages and send
      // no players. Search engines and AI assistants stay welcome below (lib/crawlers.ts).
      { userAgent: BLOCKED_CRAWLERS, disallow: "/" },
      // AI search and agents acting for a person: the same rules as search engines, named so
      // the welcome is explicit.
      { userAgent: AI_ASSISTANTS, allow: "/", disallow: NOT_FOR_CRAWLING },
      // Meta's search crawler reads the catalogue one page at a time, all day; the rest is welcome
      // to it (lib/crawlers.ts, vercel.json).
      {
        userAgent: "meta-webindexer",
        allow: "/",
        disallow: [...NOT_FOR_CRAWLING, "/games", "/releases"],
      },
      // Link previews need the share images, so they may read them.
      { userAgent: LINK_PREVIEWS, allow: "/", disallow: PRIVATE_AND_THIN },
      { userAgent: "*", allow: "/", disallow: NOT_FOR_CRAWLING },
    ],
    sitemap: absoluteUrl("/sitemap-index.xml"),
  };
}
