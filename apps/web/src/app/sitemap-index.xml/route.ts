import { countSitemapGameParts } from "@memcard/core";
import { getDb } from "@memcard/db";
import { absoluteUrl } from "@/lib/site";
import { sitemapIndex, xmlResponse } from "@/lib/sitemap-xml";

export const dynamic = "force-dynamic";

/**
 * Where search engines start (robots.txt points here): part 0 has the main
 * pages, profiles, reviews and lists; parts 1…n split the catalogue.
 */
export async function GET() {
  const parts = (await countSitemapGameParts(getDb())) + 1;
  return xmlResponse(
    sitemapIndex(Array.from({ length: parts }, (_, i) => absoluteUrl(`/sitemap-${i}.xml`))),
  );
}
