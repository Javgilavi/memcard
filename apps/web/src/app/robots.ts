import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

// Built per request so the sitemap address matches the deployment serving it.
export const dynamic = "force-dynamic";

/** Search engines may read every public page; private and thin pages are left out. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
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
    sitemap: absoluteUrl("/sitemap-index.xml"),
  };
}
