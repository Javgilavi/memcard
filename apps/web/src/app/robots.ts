import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

// Built per request so the sitemap address matches the deployment serving it.
export const dynamic = "force-dynamic";

const BULK_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "anthropic-ai",
  "CCBot",
  "Google-Extended",
  "Applebot-Extended",
  "Bytespider",
  "meta-externalagent",
  "Amazonbot",
  "PerplexityBot",
  "Diffbot",
  "ImagesiftBot",
  "Timpibot",
  "omgili",
  "AhrefsBot",
  "SemrushBot",
  "MJ12bot",
  "DotBot",
  "PetalBot",
  "DataForSeoBot",
];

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
];

/** Search engines may read every public page; private and thin pages are left out. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // Crawlers that train AI models or sell SEO data: they read thousands of pages and send
      // no players. Search engines (and AI search that links back) stay welcome below.
      { userAgent: BULK_CRAWLERS, disallow: "/" },
      // Link previews need the share images, so they may read them.
      { userAgent: LINK_PREVIEWS, allow: "/", disallow: PRIVATE_AND_THIN },
      // Everyone else skips the share images (every page's `opengraph-image`): each one costs
      // about seven times a page to draw, and search results don't show them.
      { userAgent: "*", allow: "/", disallow: [...PRIVATE_AND_THIN, "/*opengraph-image"] },
    ],
    sitemap: absoluteUrl("/sitemap-index.xml"),
  };
}
