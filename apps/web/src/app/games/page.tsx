import { BROWSE_SORTS, type BrowseSort, browseGames, listBrowseFilters } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { BrowseGrid } from "@/components/game/browse-grid";
import { PlatformSelect } from "@/components/game/platform-select";
import { EmptyState } from "@/components/ui/empty-state";
import { TabNav } from "@/components/ui/tab-nav";
import { PageTransition, TabContent } from "@/components/ui/transitions";
import { type MessageKey, t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("browse.title") };

type Search = { sort?: string; genre?: string; platform?: string };

const SORT_LABELS: Record<BrowseSort, MessageKey> = {
  popular: "browse.sort.popular",
  newest: "browse.sort.newest",
  oldest: "browse.sort.oldest",
  rating: "browse.sort.rating",
  title: "browse.sort.title",
};

/** Builds a browse URL, keeping the other filters. */
function browseHref(current: Search, next: Search) {
  const merged = { ...current, ...next };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (value && !(key === "sort" && value === "popular")) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `/games?${qs}` : "/games";
}

export default async function BrowsePage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const sort = (BROWSE_SORTS as readonly string[]).includes(search.sort ?? "")
    ? (search.sort as BrowseSort)
    : "popular";
  const db = getDb();
  const [filters, first] = await Promise.all([
    listBrowseFilters(db),
    browseGames(db, { sort, genre: search.genre, platform: search.platform, limit: 30 }),
  ]);
  const query = Object.fromEntries(
    Object.entries({ sort, genre: search.genre, platform: search.platform }).filter(([, v]) => v),
  ) as Record<string, string>;
  const activeGenre = filters.genres.find((g) => g.slug === search.genre);

  return (
    <PageTransition>
      <div className="space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold">{t("browse.title")}</h1>
            <p className="mt-1 text-ink-muted">
              {activeGenre
                ? t("browse.subtitleGenre", { genre: activeGenre.name })
                : t("browse.subtitle")}
            </p>
          </div>
          <PlatformSelect
            platforms={filters.platforms}
            current={search.platform ?? ""}
            hrefs={Object.fromEntries(
              [{ slug: "" }, ...filters.platforms].map((p) => [
                p.slug,
                browseHref(search, { platform: p.slug || undefined }),
              ]),
            )}
          />
        </header>

        <TabNav
          label={t("browse.sortLabel")}
          variant="pill"
          items={BROWSE_SORTS.map((s) => ({
            href: browseHref(search, { sort: s }),
            label: t(SORT_LABELS[s]),
            active: s === sort,
          }))}
        />

        <nav
          aria-label={t("browse.genres")}
          className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]"
        >
          <ul className="flex w-max gap-2 pb-1">
            {[{ slug: "", name: t("browse.allGenres"), count: 0 }, ...filters.genres].map(
              (genre) => {
                const active = (search.genre ?? "") === genre.slug;
                return (
                  <li key={genre.slug || "all"}>
                    <Link
                      href={browseHref(search, { genre: genre.slug || undefined })}
                      scroll={false}
                      aria-current={active ? "page" : undefined}
                      className={`inline-block rounded-full border px-3 py-1 text-sm transition ${
                        active
                          ? "border-signal bg-signal text-on-signal"
                          : "border-line bg-surface/80 text-ink-muted hover:border-ink-muted hover:text-ink"
                      }`}
                    >
                      {genre.name}
                      {genre.count ? (
                        <span className="ml-1.5 font-mono text-[10px] opacity-70">
                          {genre.count}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              },
            )}
          </ul>
        </nav>

        <TabContent contentKey={JSON.stringify(query)}>
          {first.games.length === 0 ? (
            <EmptyState title={t("browse.emptyTitle")} body={t("browse.emptyBody")} />
          ) : (
            // Keyed by the filters so changing them starts a fresh list.
            <BrowseGrid key={JSON.stringify(query)} first={first} query={query} />
          )}
        </TabContent>
      </div>
    </PageTransition>
  );
}
