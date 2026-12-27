import {
  CHECKLIST_IDS,
  listCalendarMonths,
  listSitemapGames,
  listSitemapGamesLike,
  listSitemapLists,
  listSitemapProfiles,
  listSitemapReviews,
  listSitemapSeries,
  utcDay,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { checklistPath } from "@/components/checklists/path";
import { sortedChangelog } from "@/content/updates";
import { monthPath } from "@/lib/calendar";
import { dailyAvailable } from "@/lib/daily-availability";
import { absoluteUrl } from "@/lib/site";
import { urlset, xmlResponse } from "@/lib/sitemap-xml";
import { socialAvailable } from "@/lib/social-availability";

export const dynamic = "force-dynamic";

function changelogUpdated() {
  const latest = sortedChangelog()[0];
  return latest ? new Date(`${latest.date}T00:00:00Z`) : null;
}

/**
 * One sitemap part, served at /sitemap-<part>.xml (a rewrite in next.config.ts): 0 has the main
 * pages, profiles, reviews and shelves, 1 the games, and 2 the lists of them that people look for:
 * a series in order, and the games like one they loved. There used to be more, and search engines
 * ask for those until they've been told a few times that they're gone.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ part: string }> }) {
  const { part } = await params;
  if (!["0", "1", "2"].includes(part)) return new Response("Not found", { status: 404 });
  const db = getDb();

  if (part === "1") {
    const games = await listSitemapGames(db);
    return xmlResponse(
      urlset(
        games.map((g) => ({ url: absoluteUrl(`/games/${g.slug}`), lastModified: g.updatedAt })),
      ),
    );
  }

  if (part === "2") {
    const [series, alike] = await Promise.all([listSitemapSeries(db), listSitemapGamesLike(db)]);
    return xmlResponse(
      urlset([
        ...series.map(({ slug }) => ({ url: absoluteUrl(`/series/${slug}`) })),
        ...alike.map(({ slug }) => ({ url: absoluteUrl(`/games-like/${slug}`) })),
      ]),
    );
  }

  const [months, profiles, reviews, lists] = await Promise.all([
    listCalendarMonths(db, utcDay()),
    listSitemapProfiles(db),
    listSitemapReviews(db, { safety: socialAvailable() }),
    socialAvailable() ? listSitemapLists(db) : Promise.resolve([]),
  ]);
  return xmlResponse(
    urlset([
      { url: absoluteUrl("/") },
      { url: absoluteUrl("/games") },
      { url: absoluteUrl("/releases") },
      ...months.map(({ month }) => ({ url: absoluteUrl(monthPath(month)) })),
      ...(socialAvailable() ? [{ url: absoluteUrl("/shelves") }] : []),
      { url: absoluteUrl("/checklists") },
      ...CHECKLIST_IDS.map((id) => ({ url: absoluteUrl(checklistPath(id)) })),
      ...(dailyAvailable()
        ? [{ url: absoluteUrl("/daily") }, { url: absoluteUrl("/daily/past") }]
        : []),
      { url: absoluteUrl("/changelog"), lastModified: changelogUpdated() },
      { url: absoluteUrl("/roadmap") },
      { url: absoluteUrl("/install") },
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
