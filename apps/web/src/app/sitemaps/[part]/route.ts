import { listSitemapGames, listSitemapProfiles, listSitemapReviews } from "@memcard/core";
import { getDb } from "@memcard/db";
import { absoluteUrl } from "@/lib/site";
import { urlset, xmlResponse } from "@/lib/sitemap-xml";

export const dynamic = "force-dynamic";

/** One sitemap part, served at /sitemap-<part>.xml (a rewrite in next.config.ts); see sitemap-index.xml. */
export async function GET(_request: Request, { params }: { params: Promise<{ part: string }> }) {
  const { part: raw } = await params;
  const part = /^\d{1,4}$/.test(raw) ? Number(raw) : -1;
  if (part < 0) return new Response("Not found", { status: 404 });
  const db = getDb();

  if (part > 0) {
    const games = await listSitemapGames(db, part - 1);
    if (games.length === 0) return new Response("Not found", { status: 404 });
    return xmlResponse(
      urlset(
        games.map((g) => ({ url: absoluteUrl(`/games/${g.slug}`), lastModified: g.updatedAt })),
      ),
    );
  }

  const [profiles, reviews] = await Promise.all([listSitemapProfiles(db), listSitemapReviews(db)]);
  return xmlResponse(
    urlset([
      { url: absoluteUrl("/") },
      { url: absoluteUrl("/games") },
      ...profiles.map((p) => ({
        url: absoluteUrl(`/u/${encodeURIComponent(p.handle)}`),
        lastModified: p.updatedAt,
      })),
      ...reviews.map((r) => ({
        url: absoluteUrl(`/saves/${r.saveId}`),
        lastModified: r.updatedAt,
      })),
    ]),
  );
}
