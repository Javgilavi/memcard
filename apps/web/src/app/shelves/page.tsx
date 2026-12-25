import { browseShelves } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrowseTabs } from "@/components/layout/browse-tabs";
import { ListCard } from "@/components/list/list-card";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { SignInLink } from "@/components/ui/sign-in-link";
import { TabNav } from "@/components/ui/tab-nav";
import { PageTransition } from "@/components/ui/transitions";
import { type MessageKey, t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";

// Sorted, searched and later pages are the same shelves; search engines index the plain list.
export const metadata: Metadata = {
  title: t("shelves.title"),
  description: t("shelves.lead"),
  alternates: { canonical: "/shelves" },
};

type Search = { sort?: string; q?: string; page?: string };
type View = "popular" | "recent" | "following";

const VIEW_LABELS: Record<View, MessageKey> = {
  popular: "shelves.popular",
  recent: "shelves.recent",
  following: "shelves.following",
};

/** An address of this page, without what's already the default. */
function shelvesHref({ view, query, page }: { view: View; query: string; page: number }) {
  const params = new URLSearchParams();
  if (view !== "popular") params.set("sort", view);
  if (query) params.set("q", query);
  if (page > 1) params.set("page", String(page));
  return `/shelves${params.size ? `?${params}` : ""}`;
}

/** Shelves everyone made: the most liked, the latest, or those by people you follow. */
export default async function ShelvesPage({ searchParams }: { searchParams: Promise<Search> }) {
  if (!socialAvailable()) notFound();
  const search = firstValues(await searchParams);
  const viewer = await getViewer();
  const views: View[] = viewer ? ["popular", "recent", "following"] : ["popular", "recent"];
  const view = views.find((v) => v === search.sort) ?? "popular";
  const query = (search.q ?? "").trim().slice(0, 80);
  const page = Math.max(1, Number.parseInt(search.page ?? "1", 10) || 1);
  const { shelves, hasMore } = await browseShelves(
    getDb(),
    {
      sort: view === "popular" ? "popular" : "recent",
      following: view === "following",
      query,
      page,
    },
    viewer?.id,
  );

  return (
    <PageTransition>
      <div className="space-y-6">
        <BrowseTabs active="shelves" />
        <header>
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-4xl font-bold">{t("shelves.title")}</h1>
            {viewer ? (
              <Link
                href={`/u/${encodeURIComponent(viewer.handle)}/shelves?new=1`}
                className={buttonClass("primary")}
              >
                + {t("lists.new")}
              </Link>
            ) : (
              <SignInLink className={buttonClass("primary")}>+ {t("lists.new")}</SignInLink>
            )}
          </div>
          <p className="mt-1 max-w-2xl text-ink-muted">{t("shelves.lead")}</p>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <TabNav
            label={t("shelves.sortLabel")}
            variant="pill"
            items={views.map((v) => ({
              href: shelvesHref({ view: v, query, page: 1 }),
              label: t(VIEW_LABELS[v]),
              active: v === view,
            }))}
          />
          <search className="block w-full sm:w-auto">
            <form action="/shelves" className="flex gap-2">
              {view === "popular" ? null : <input type="hidden" name="sort" value={view} />}
              <input
                name="q"
                type="search"
                defaultValue={query}
                maxLength={80}
                autoComplete="off"
                aria-label={t("shelves.searchLabel")}
                placeholder={t("shelves.searchPlaceholder")}
                className="min-h-11 w-full min-w-0 rounded-sm border border-line bg-surface px-3 text-ink placeholder:text-ink-muted focus:border-ink-muted sm:w-64"
              />
              <button type="submit" className={buttonClass("secondary")}>
                {t("shelves.searchButton")}
              </button>
            </form>
          </search>
        </div>

        {query && shelves.length > 0 ? (
          <p className="text-sm text-ink-muted" role="status">
            {t("shelves.results", { query })}{" "}
            <Link
              href={shelvesHref({ view, query: "", page: 1 })}
              className="font-semibold text-signal-text hover:underline"
            >
              {t("shelves.clear")}
            </Link>
          </p>
        ) : null}

        {/* For moving from heading to heading: each shelf below has its own. */}
        <h2 className="sr-only">{t(VIEW_LABELS[view])}</h2>
        {shelves.length > 0 ? (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shelves.map((shelf) => (
              <li key={shelf.id}>
                <ListCard
                  list={shelf}
                  owner={shelf.owner}
                  href={`/u/${encodeURIComponent(shelf.owner.handle)}/shelves/${shelf.id}`}
                />
              </li>
            ))}
          </ul>
        ) : query ? (
          <EmptyState
            title={t("shelves.noResults", { query })}
            body={t("shelves.noResultsBody")}
            action={
              <Link
                href={shelvesHref({ view: "popular", query: "", page: 1 })}
                className={buttonClass("secondary")}
              >
                {t("shelves.clear")}
              </Link>
            }
          />
        ) : view === "following" ? (
          <EmptyState
            title={t("shelves.followingEmpty")}
            body={t("shelves.followingEmptyBody")}
            action={
              <Link href="/people" className={buttonClass("secondary")}>
                {t("shelves.findPeople")}
              </Link>
            }
          />
        ) : (
          <EmptyState title={t("shelves.empty")} body={t("shelves.emptyBody")} />
        )}

        {page > 1 || hasMore ? (
          <nav aria-label={t("shelves.pages")} className="flex justify-between gap-4 text-sm">
            {page > 1 ? (
              <Link
                href={shelvesHref({ view, query, page: page - 1 })}
                className="inline-flex min-h-6 items-center font-semibold text-signal-text hover:underline"
              >
                ← {t("shelves.previous")}
              </Link>
            ) : (
              <span />
            )}
            {hasMore ? (
              <Link
                href={shelvesHref({ view, query, page: page + 1 })}
                className="inline-flex min-h-6 items-center font-semibold text-signal-text hover:underline"
              >
                {t("shelves.next")} →
              </Link>
            ) : null}
          </nav>
        ) : null}
      </div>
    </PageTransition>
  );
}
