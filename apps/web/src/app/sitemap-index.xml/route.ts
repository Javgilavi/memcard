import { absoluteUrl } from "@/lib/site";
import { sitemapIndex, xmlResponse } from "@/lib/sitemap-xml";

// Built per request so the addresses match the deployment serving it.
export const dynamic = "force-dynamic";

/** Where search engines start (robots.txt points here): its parts are in app/sitemaps. */
export function GET() {
  return xmlResponse(
    sitemapIndex(["/sitemap-0.xml", "/sitemap-1.xml", "/sitemap-2.xml"].map(absoluteUrl)),
  );
}
