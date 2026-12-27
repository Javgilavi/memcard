import {
  countByStatus,
  getSaleAlerts,
  type LibrarySort,
  type LibraryStatus,
  listAwaitedReleases,
  listByStatus,
  listConnectedAccounts,
  listSales,
  statusSchema,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { bringWishlistAction } from "@/app/settings/connections-actions";
import { lookForSalesAction } from "@/app/settings/sales-actions";
import { FirstGames } from "@/components/game/first-games";
import { GameGrid } from "@/components/game/game-card";
import { SteamWishlist } from "@/components/profile/steam-wishlist";
import { WishCalendar } from "@/components/profile/wish-calendar";
import { LookForSales } from "@/components/sales/look-for-sales";
import { WishlistSales } from "@/components/sales/wishlist-sales";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { Pager } from "@/components/ui/pager";
import { buttonClass } from "@/components/ui/primitives";
import { TabNav } from "@/components/ui/tab-nav";
import { PageTransition } from "@/components/ui/transitions";
import { guessCountry } from "@/lib/countries";
import { CALENDAR } from "@/lib/feeds";
import { todayIso } from "@/lib/format";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { sharedEnd } from "@/lib/sale-text";
import { salesAvailable } from "@/lib/sales";
import { firstValues, pageNumber } from "@/lib/search-params";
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
  searchParams: Promise<{
    status?: string;
    sort?: string;
    q?: string;
    page?: string;
    /** Only what's on sale, on one's own wishlist. */
    sale?: string;
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  return profile ? { title: t("queue.title", { name: profile.name }) } : MISSING;
}

export default async function QueuePage({ params, searchParams }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const query = firstValues(await searchParams);
  const status = statusSchema.catch("queued").parse(query.status);
  const sort = SORTS.find((s) => s.value === query.sort)?.value ?? "added";
  const search = (query.q ?? "").trim().slice(0, 60);
  const page = pageNumber(query.page);
  const offset = (page - 1) * PAGE_SIZE;
  const [found, counts, viewer] = await Promise.all([
    // One more than fits, to know whether there's another page.
    listByStatus(getDb(), profile.id, status, { sort, search, offset, limit: PAGE_SIZE + 1 }),
    countByStatus(getDb(), profile.id),
    getViewer(),
  ]);
  const isMe = viewer?.id === profile.id;
  const mine = isMe && status === "wishlist" && salesAvailable();
  const [alerts, sales] = mine
    ? await Promise.all([getSaleAlerts(getDb(), profile.id), listSales(getDb(), profile.id)])
    : [null, []];
  // Where they buy, or probably do.
  const country = alerts?.country ?? guessCountry(await headers());
  const onlySales = Boolean(query.sale) && !search && sales.length > 0;
  const list = onlySales ? sales.slice(offset) : found;
  const games = list.slice(0, PAGE_SIZE);
  const more = list.length > PAGE_SIZE;
  const total = onlySales ? sales.length : counts[status];
  // Their wishlist may be on Steam: it can come here (Settings turns it off again). Not offered on
  // top of a long one, which they've made here themselves; Settings still does.
  const wishing = isMe && status === "wishlist" && !search && !onlySales && page === 1;
  const steam = wishing
    ? (await listConnectedAccounts(getDb(), profile.id)).find((a) => a.provider === "steam")
    : undefined;
  const toCome = wishing
    ? await listAwaitedReleases(getDb(), profile.id, todayIso(), { ...CALENDAR, behind: -1 })
    : [];
  // Changing the status, sort or search starts again at the first page.
  const href = (next: {
    status?: string;
    sort?: string;
    q?: string;
    page?: string;
    sale?: string;
  }) => {
    const params = { status, sort, q: search, ...next };
    return `?${new URLSearchParams(Object.entries(params).filter(([, value]) => value))}`;
  };
  // A page past the end (the list got shorter): the last one, or the first of a search.
  if (games.length === 0 && page > 1) {
    const last = search ? 1 : Math.max(1, Math.ceil(total / PAGE_SIZE));
    const sale = onlySales ? "1" : "";
    redirect(`/u/${encodeURIComponent(profile.handle)}/queue${href({ page: String(last), sale })}`);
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
          {counts[status] > 1 ? (
            <TabNav
              label={t("queue.sort")}
              items={SORTS.map((s) => ({
                href: href({ sort: s.value }),
                label: s.label,
                active: !onlySales && s.value === sort,
              }))}
            />
          ) : null}
        </div>
        {isMe && (status === "queued" || status === "paused") && games.length > 0 ? (
          <Link href="/next" className={buttonClass("secondary")}>
            {t("picker.link")}
          </Link>
        ) : null}
        {steam?.status === "ok" && !steam.wishlist && counts.wishlist <= SHORT_LIST ? (
          <SteamWishlist on={false} act={bringWishlistAction} />
        ) : null}
        {toCome.length > 0 ? <WishCalendar handle={profile.handle} days={toCome.length} /> : null}
        {mine && games.length > 0 && !search ? (
          <WishlistSales
            country={country}
            offer={alerts ? null : <LookForSales country={country} act={lookForSalesAction} />}
            onSale={sales.length}
            until={sharedEnd(sales.map(({ sale }) => sale))}
            waiting={alerts?.checkedAt === null}
            only={onlySales}
            href={href(onlySales ? {} : { sale: "1" })}
          />
        ) : null}
        {/* Worth a search box when it's long. */}
        {(counts[status] > SHORT_LIST && !onlySales) || search ? (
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
          <GameGrid
            games={games}
            datesAfter={todayIso()}
            sales={new Map(sales.map(({ id, sale }) => [id, sale]))}
          />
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
              !isMe
                ? undefined
                : wishing && !steam
                  ? `${t("queue.emptyHint")} ${t("queue.steamOffer")}`
                  : t("queue.emptyHint")
            }
            action={
              isMe ? (
                <div className="flex flex-wrap justify-center gap-2">
                  {status === "finished" ? (
                    <FirstGames toRate={0} />
                  ) : (
                    <Link href="/games" className={buttonClass("primary")}>
                      {t("home.heroBrowse")}
                    </Link>
                  )}
                  {wishing && !steam ? (
                    <Link href="/settings/connections" className={buttonClass("secondary")}>
                      {t("queue.steamConnect")}
                    </Link>
                  ) : null}
                </div>
              ) : undefined
            }
          />
        )}
        <Pager
          page={page}
          more={more}
          href={(to) => href({ page: String(to), sale: onlySales ? "1" : "" })}
          shown={
            games.length > 0 && !search
              ? { from: offset + 1, to: offset + games.length, total }
              : undefined
          }
        />
      </div>
    </PageTransition>
  );
}
