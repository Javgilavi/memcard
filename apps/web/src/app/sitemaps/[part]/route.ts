import {
  listSitemapGames,
  listSitemapLists,
  listSitemapProfiles,
  listSitemapReviews,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { sortedChangelog } from "@/content/updates";
import { absoluteUrl } from "@/lib/site";
import { urlset, xmlResponse } from "@/lib/sitemap-xml";
import { socialAvailable } from "@/lib/social-availability";

export const dynamic = "force-dynamic";

function changelogUpdated() {
  const latest = sortedChangelog()[0];
  return latest ? new Date(`${latest.date}T00:00:00Z`) : null;
}

/** Sitemap part 0 or 1, served at /sitemap-<part>.xml (a rewrite in next.config.ts); see sitemap-index.xml. */
export async function GET(_request: Request, { params }: { params: Promise<{ part: string }> }) {
  const { part: raw } = await params;
  const part = /^\d{1,4}$/.test(raw) ? Number(raw) : -1;
  if (part < 0) return new Response("Not found", { status: 404 });
  const db = getDb();

  // Parts past 1 split the whole catalogue once; search engines that still ask get a 404
  // and drop them.
  if (part > 1) return new Response("Not found", { status: 404 });
  if (part === 1) {
    const games = await listSitemapGames(db);
    return xmlResponse(
      urlset(
        games.map((g) => ({ url: absoluteUrl(`/games/${g.slug}`), lastModified: g.updatedAt })),
      ),
    );
  }

  const [profiles, reviews, lists] = await Promise.all([
    listSitemapProfiles(db),
    listSitemapReviews(db, { safety: socialAvailable() }),
    socialAvailable() ? listSitemapLists(db) : Promise.resolve([]),
  ]);
  return xmlResponse(
    urlset([
      { url: absoluteUrl("/") },
      { url: absoluteUrl("/games") },
      { url: absoluteUrl("/changelog"), lastModified: changelogUpdated() },
      { url: absoluteUrl("/roadmap") },
      { url: absoluteUrl("/guidelines") },
      { url: absoluteUrl("/privacy") },
      ...profiles.map((p) => ({
        url: absoluteUrl(`/u/${encodeURIComponent(p.handle)}`),
        lastModified: p.updatedAt,
      })),
      ...reviews.map((r) => ({
        url: absoluteUrl(`/saves/${r.saveId}`),
        lastModified: r.updatedAt,
      })),
      ...lists.map((l) => ({
        url: absoluteUrl(`/u/${encodeURIComponent(l.handle)}/shelves/${l.id}`),
        lastModified: l.updatedAt,
      })),
    ]),
  );
}
