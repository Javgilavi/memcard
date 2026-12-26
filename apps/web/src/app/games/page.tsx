import {
  BROWSE_SORTS,
  type BrowseSort,
  genreStyle,
  listStatusesSince,
  utcDay,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { BrowseGrid } from "@/components/game/browse-grid";
import { FilterSelect } from "@/components/game/filter-select";
import { BrowseTabs } from "@/components/layout/browse-tabs";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { ScrollRow } from "@/components/ui/scroll-row";
import { TabNav } from "@/components/ui/tab-nav";
import { PageTransition, TAB_TRANSITION } from "@/components/ui/transitions";
import { browsePage, cachedBrowseFilters } from "@/lib/catalogue-cache";
import { type MessageKey, t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";

// Sorted and filtered views are the same catalogue; search engines index the plain list.
export const metadata: Metadata = { title: t("browse.title"), alternates: { canonical: "/games" } };

type Search = { sort?: string; genre?: string; platform?: string; tag?: string };

const LABEL_GROUPS: { category: string; title: MessageKey }[] = [
  { category: "award", title: "labels.award" },
  { category: "perspective", title: "labels.perspective" },
  { category: "players", title: "labels.players" },
  { category: "style", title: "labels.style" },
  { category: "setting", title: "labels.setting" },
  { category: "look", title: "labels.look" },
  { category: "content", title: "labels.content" },
  { category: "rating", title: "labels.rating" },
];

const SORT_LABELS: Record<BrowseSort, MessageKey> = {
  popular: "browse.sort.popular",
  newest: "browse.sort.newest",
  upcoming: "browse.sort.upcoming",
  oldest: "browse.sort.oldest",
  rating: "browse.sort.rating",
  title: "browse.sort.title",
};

/** Builds a browse URL, keeping the other filters, and nothing else the address came with. */
function browseHref(current: Search, next: Search) {
  const merged = { ...current, ...next };
  const params = new URLSearchParams();
  for (const key of ["sort", "genre", "platform", "tag"] as const) {
    const value = merged[key];
    if (value && !(key === "sort" && value === "popular")) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `/games?${qs}` : "/games";
}

export default async function BrowsePage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = firstValues(await searchParams);
  const sort = (BROWSE_SORTS as readonly string[]).includes(search.sort ?? "")
    ? (search.sort as BrowseSort)
    : "popular";
  const viewer = sort === "upcoming" ? await getViewer() : null;
  const [filters, wishes, first] = await Promise.all([
    cachedBrowseFilters(),
    viewer ? listStatusesSince(getDb(), viewer.id, utcDay()) : null,
    browsePage({
      sort,
      genre: search.genre,
      platform: search.platform,
      tag: search.tag,
      limit: 30,
    }),
  ]);
  const query = Object.fromEntries(
    Object.entries({
      sort,
      genre: search.genre,
      platform: search.platform,
      tag: search.tag,
    }).filter(([, v]) => v),
  ) as Record<string, string>;
  const activeGenre = filters.genres.find((g) => g.slug === search.genre);
  const activeLabel = filters.tags.find((l) => l.slug === search.tag);

  return (
    <PageTransition>
      <div className="space-y-6">
        <BrowseTabs active="games" />
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold">{t("browse.title")}</h1>
            <p className="mt-1 text-ink-muted">
              {activeGenre
                ? t("browse.subtitleGenre", { genre: activeGenre.name })
                : t("browse.subtitle")}
            </p>
            {activeLabel ? (
              <Link
                href={browseHref(search, { tag: undefined })}
                scroll={false}
                transitionTypes={TAB_TRANSITION}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-ink bg-surface px-3 py-0.5 text-sm"
                aria-label={t("browse.clearLabel", { label: activeLabel.name })}
              >
                {activeLabel.name} <span aria-hidden="true">×</span>
              </Link>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
            <FilterSelect
              label={t("browse.platform")}
              allLabel={t("browse.allPlatforms")}
              current={search.platform ?? ""}
              groups={[
                {
                  options: filters.platforms.map((p) => ({
                    value: p.slug,
                    label: `${p.name} (${p.count})`,
                  })),
                },
              ]}
              hrefs={Object.fromEntries(
                [{ slug: "" }, ...filters.platforms].map((p) => [
                  p.slug,
                  browseHref(search, { platform: p.slug || undefined }),
                ]),
              )}
            />
            <FilterSelect
              label={t("browse.label")}
              allLabel={t("browse.allLabels")}
              current={search.tag ?? ""}
              groups={LABEL_GROUPS.map((g) => ({
                label: t(g.title),
                options: filters.tags
                  .filter((l) => l.category === g.category)
                  .map((l) => ({ value: l.slug, label: `${l.name} (${l.count})` })),
              })).filter((g) => g.options.length > 0)}
              hrefs={Object.fromEntries(
                [{ slug: "" }, ...filters.tags].map((l) => [
                  l.slug,
                  browseHref(search, { tag: l.slug || undefined }),
                ]),
              )}
            />
          </div>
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

        <ScrollRow label={t("browse.genres")}>
          <ul className="flex w-max gap-2 py-0.5">
            {[{ slug: "", name: t("browse.allGenres"), count: 0 }, ...filters.genres].map(
              (genre) => {
                const active = (search.genre ?? "") === genre.slug;
                return (
                  <li key={genre.slug || "all"}>
                    <Link
                      href={browseHref(search, { genre: genre.slug || undefined })}
                      scroll={false}
                      transitionTypes={TAB_TRANSITION}
                      aria-current={active ? "page" : undefined}
                      className={`inline-block rounded-full border px-3 py-1 text-sm transition ${
                        active
                          ? "border-signal bg-signal text-on-signal"
                          : "border-line bg-surface/80 text-ink-muted hover:border-ink-muted hover:text-ink"
                      }`}
                    >
                      {genre.slug ? (
                        <span
                          aria-hidden="true"
                          className="mr-1.5 inline-block size-2 rounded-full align-middle"
                          style={{ background: genreStyle(genre.slug).frame }}
                        />
                      ) : null}
                      {genre.name}
                      {genre.count ? (
                        <span
                          className={`ml-1.5 font-mono text-[10px] ${active ? "" : "text-ink-muted"}`}
                        >
                          {genre.count}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              },
            )}
          </ul>
        </ScrollRow>
        {first.games.length === 0 ? (
          <EmptyState
            title={t("browse.emptyTitle")}
            body={t("browse.emptyBody")}
            action={
              <Link href="/games" className={buttonClass("secondary")}>
                {t("browse.emptyAll")}
              </Link>
            }
          />
        ) : (
          <BrowseGrid first={first} query={query} wishes={wishes} />
        )}
      </div>
    </PageTransition>
  );
}
