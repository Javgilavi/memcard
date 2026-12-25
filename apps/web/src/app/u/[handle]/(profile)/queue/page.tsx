import {
  countByStatus,
  type LibrarySort,
  type LibraryStatus,
  listByStatus,
  listConnectedAccounts,
  statusSchema,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { bringWishlistAction } from "@/app/settings/connections-actions";
import { GameGrid } from "@/components/game/game-card";
import { SteamWishlist } from "@/components/profile/steam-wishlist";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { Pager } from "@/components/ui/pager";
import { buttonClass } from "@/components/ui/primitives";
import { TabNav } from "@/components/ui/tab-nav";
import { PageTransition } from "@/components/ui/transitions";
import { todayIso } from "@/lib/format";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { loadProfile } from "../../load";

const TABS: LibraryStatus[] = ["queued", "wishlist", "playing", "paused", "finished", "dropped"];
const SORTS: { value: LibrarySort; label: string }[] = [
  { value: "added", label: t("queue.sortAdded") },
  { value: "title", label: t("queue.sortTitle") },
  { value: "release", label: t("queue.sortRelease") },
];

const PAGE_SIZE = 60;
/** A list this long fits on a couple of screens. */
const SHORT_LIST = 12;

type Props = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ status?: string; sort?: string; q?: string; page?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  return profile ? { title: t("queue.title", { name: profile.name }) } : {};
}

export default async function QueuePage({ params, searchParams }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const query = firstValues(await searchParams);
  const status = statusSchema.catch("queued").parse(query.status);
  const sort = SORTS.find((s) => s.value === query.sort)?.value ?? "added";
  const search = (query.q ?? "").trim().slice(0, 60);
  const page = Math.max(1, Math.min(1000, Math.trunc(Number(query.page)) || 1));
  const offset = (page - 1) * PAGE_SIZE;
  const [found, counts, viewer] = await Promise.all([
    // One more than fits, to know whether there's another page.
    listByStatus(getDb(), profile.id, status, { sort, search, offset, limit: PAGE_SIZE + 1 }),
    countByStatus(getDb(), profile.id),
    getViewer(),
  ]);
  const games = found.slice(0, PAGE_SIZE);
  const more = found.length > PAGE_SIZE;
  const isMe = viewer?.id === profile.id;
  // Their wishlist may be on Steam: it can come here (Settings turns it off again). Not offered on
  // top of a long one, which they've made here themselves; Settings still does.
  const wishing = isMe && status === "wishlist" && !search && page === 1;
  const steam = wishing
    ? (await listConnectedAccounts(getDb(), profile.id)).find((a) => a.provider === "steam")
    : undefined;
  // Changing the status, sort or search starts again at the first page.
  const href = (next: { status?: string; sort?: string; q?: string; page?: string }) => {
    const params = { status, sort, q: search, ...next };
    return `?${new URLSearchParams(Object.entries(params).filter(([, value]) => value))}`;
  };
  // A page past the end (the list got shorter): the last one, or the first of a search.
  if (games.length === 0 && page > 1) {
    const last = search ? 1 : Math.max(1, Math.ceil(counts[status] / PAGE_SIZE));
    redirect(`/u/${encodeURIComponent(profile.handle)}/queue${href({ page: String(last) })}`);
  }

  return (
    <PageTransition>
      <div className="space-y-6">
        <h2 className="sr-only">{t("queue.title", { name: profile.name })}</h2>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <TabNav
            label={t("game.status")}
            variant="pill"
            items={TABS.map((tab) => ({
              href: href({ status: tab }),
              label: t(`status.${tab}`),
              active: tab === status,
              count: counts[tab],
            }))}
          />
          <TabNav
            label={t("queue.sort")}
            items={SORTS.map((s) => ({
              href: href({ sort: s.value }),
              label: s.label,
              active: s.value === sort,
            }))}
          />
        </div>
        {isMe && (status === "queued" || status === "paused") && games.length > 0 ? (
          <Link href="/next" className={buttonClass("secondary")}>
            {t("picker.link")}
          </Link>
        ) : null}
        {steam?.status === "ok" && !steam.wishlist && counts.wishlist <= SHORT_LIST ? (
          <SteamWishlist on={false} act={bringWishlistAction} />
        ) : null}
        {/* Worth a search box when it's long. */}
        {counts[status] > SHORT_LIST || search ? (
          <search className="block max-w-md">
            <form className="flex gap-2">
              <input type="hidden" name="status" value={status} />
              <input type="hidden" name="sort" value={sort} />
              <input
                key={search}
                name="q"
                type="search"
                defaultValue={search}
                maxLength={60}
                autoComplete="off"
                aria-label={t("queue.search")}
                placeholder={t("queue.search")}
                className="min-h-10 min-w-0 flex-1 border border-line bg-surface px-3 text-ink placeholder:text-ink-muted focus:border-ink-muted"
              />
              <button type="submit" className={buttonClass("secondary")}>
                {t("queue.searchButton")}
              </button>
            </form>
          </search>
        ) : null}
        {games.length > 0 ? (
          <GameGrid games={games} datesAfter={todayIso()} />
        ) : search ? (
          <EmptyState
            title={t("queue.noMatch", { query: search })}
            body={t("queue.noMatchHint")}
            action={
              <Link href={href({ q: "" })} className={buttonClass("secondary")}>
                {t("queue.clearSearch")}
              </Link>
            }
          />
        ) : (
          <EmptyState
            title={t("queue.empty")}
            body={
              wishing && !steam
                ? `${t("queue.emptyHint")} ${t("queue.steamOffer")}`
                : t("queue.emptyHint")
            }
            action={
              wishing && !steam ? (
                <Link href="/settings#connections" className={buttonClass("secondary")}>
                  {t("queue.steamConnect")}
                </Link>
              ) : undefined
            }
          />
        )}
        <Pager
          page={page}
          more={more}
          href={(to) => href({ page: String(to) })}
          shown={
            games.length > 0 && !search
              ? { from: offset + 1, to: offset + games.length, total: counts[status] }
              : undefined
          }
        />
      </div>
    </PageTransition>
  );
}
