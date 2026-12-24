import { absoluteUrl } from "@/lib/site";
import { sitemapIndex, xmlResponse } from "@/lib/sitemap-xml";

// Built per request so the addresses match the deployment serving it.
export const dynamic = "force-dynamic";

/** Where search engines start (robots.txt points here): one part for people and one for games. */
export function GET() {
  return xmlResponse(sitemapIndex(["/sitemap-0.xml", "/sitemap-1.xml"].map(absoluteUrl)));
}
