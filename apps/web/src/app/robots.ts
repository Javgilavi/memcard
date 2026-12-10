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
  "/search",
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
  "/offline",
  "/media/",
  // The MCP endpoints and the assistant sign-in answer assistants a person connected, not crawlers.
  "/mcp",
  "/connect",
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
      {
        userAgent: AI_ASSISTANTS,
        allow: "/",
        disallow: [...PRIVATE_AND_THIN, "/*opengraph-image"],
      },
      // Link previews need the share images, so they may read them.
      { userAgent: LINK_PREVIEWS, allow: "/", disallow: PRIVATE_AND_THIN },
      // Everyone else skips the share images (every page's `opengraph-image`): each one costs
      // about seven times a page to draw, and search results don't show them.
      { userAgent: "*", allow: "/", disallow: [...PRIVATE_AND_THIN, "/*opengraph-image"] },
    ],
    sitemap: absoluteUrl("/sitemap-index.xml"),
  };
}
