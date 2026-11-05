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

/** Search engines may read every public page; private and thin pages are left out. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // Crawlers that train AI models or sell SEO data: they read thousands of pages and send
      // no players. Search engines (and AI search that links back) stay welcome below.
      { userAgent: BULK_CRAWLERS, disallow: "/" },
      {
        userAgent: "*",
        allow: "/",
        disallow: [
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
        ],
      },
    ],
    sitemap: absoluteUrl("/sitemap-index.xml"),
  };
}
