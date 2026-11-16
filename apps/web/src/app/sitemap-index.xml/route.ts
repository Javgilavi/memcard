import { absoluteUrl } from "@/lib/site";
import { sitemapIndex, xmlResponse } from "@/lib/sitemap-xml";

export const dynamic = "force-dynamic";

/**
 * Where search engines start (robots.txt points here): part 0 has the main pages, profiles,
 * reviews and lists; part 1 the game pages (a capped selection, see core/sitemap.ts).
 */
export async function GET() {
  return xmlResponse(sitemapIndex([0, 1].map((part) => absoluteUrl(`/sitemap-${part}.xml`))));
}
