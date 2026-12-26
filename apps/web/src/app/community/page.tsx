import {
  COMMUNITY_KINDS,
  COMMUNITY_TOPICS,
  countModerationWork,
  isCommunityModerator,
  listCommunityNotifications,
  listCommunityThreads,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { games, users } from "@memcard/db/schema";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ThreadCard } from "@/components/community/thread-card";
import Link from "@/components/ui/link";
import { SignInLink } from "@/components/ui/sign-in-link";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";

export const metadata: Metadata = { title: t("community.title") };
export const dynamic = "force-dynamic";

type Search = {
  game?: string;
  author?: string;
  kind?: string;
  topic?: string;
  sort?: string;
  scope?: string;
  q?: string;
  page?: string;
};

/** What to say when there's nothing to list, and where to go from there. */
const NO_MATCH = {
  title: "community.noMatch",
  body: "community.noMatchBody",
  action: "community.showAll",
  href: "/community",
} as const;
const NOTHING_SAVED = {
  title: "community.emptySaved",
  body: "community.emptySavedBody",
  action: "community.showAll",
  href: "/community",
} as const;
const NOBODY_YET = {
  title: "community.emptyFollowing",
  body: "community.emptyFollowingBody",
  action: "people.title",
  href: "/people",
} as const;
const NOTHING_YET = {
  title: "community.emptyTitle",
  body: "community.emptyBody",
  action: "community.showAll",
} as const;

function communityHref(current: Search, changes: Partial<Search>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...current, ...changes })) {
    if (value && value !== "all" && value !== "active" && value !== "1") params.set(key, value);
  }
  return `/community${params.size ? `?${params.toString()}` : ""}`;
}

export default async function CommunityPage({ searchParams }: { searchParams: Promise<Search> }) {
  if (!communityAvailable()) notFound();
  const raw = firstValues(await searchParams);
  const viewer = await getViewer();
  const db = getDb();
  const [game] = raw.game
    ? await db
        .select({ id: games.id, slug: games.slug, title: games.title })
        .from(games)
        .where(eq(games.slug, raw.game))
    : [];
  const [author] = raw.author
    ? await db
        .select({ id: users.id, handle: users.handle })
        .from(users)
        .where(eq(users.handle, raw.author))
    : [];
  const kind = COMMUNITY_KINDS.find((value) => value === raw.kind);
  const topic = COMMUNITY_TOPICS.find((value) => value === raw.topic);
  const sort = raw.sort === "recent" || raw.sort === "helpful" ? raw.sort : "active";
  const scope = viewer && (raw.scope === "following" || raw.scope === "saved") ? raw.scope : "all";
  const page = Math.max(1, Number.parseInt(raw.page ?? "1", 10) || 1);
  const [list, notifications, admin, moderation] = await Promise.all([
    listCommunityThreads(db, {
      gameId: game?.id,
      authorId: author?.id,
      kind,
      topic,
      sort,
      scope,
      query: raw.q,
      page,
      viewerId: viewer?.id,
    }),
    viewer ? listCommunityNotifications(db, viewer.id) : Promise.resolve([]),
    viewer ? isCommunityModerator(db, viewer.id) : Promise.resolve(false),
    viewer ? countModerationWork(db, viewer.id) : Promise.resolve(0),
  ]);
  const filters: Search = {
    game: game?.slug,
    author: author?.handle,
    kind,
    topic,
    sort,
    scope,
    q: raw.q?.slice(0, 100),
    page: String(page),
  };
  const unread = notifications.filter((item) => !item.readAt).length;
  const empty = filters.q?.trim()
    ? NO_MATCH
    : scope === "saved"
      ? NOTHING_SAVED
      : scope === "following"
        ? NOBODY_YET
        : { ...NOTHING_YET, href: kind || topic || author || page > 1 ? "/community" : undefined };
  const newThread = `/community/new${game ? `?game=${game.slug}` : ""}`;

  return (
    <PageTransition>
      <div className="community-page">
        <header className="community-hero">
          <div className="community-hero-copy">
            <p className="community-overline">{t("community.heroOverline")}</p>
            <h1>{game ? game.title : t("community.title")}</h1>
            <p>{game ? t("community.gameThreads") : t("community.intro")}</p>
            <div className="community-hero-actions">
              {viewer ? (
                <Link className="community-primary-button" href={newThread}>
                  <span aria-hidden="true">✎</span> {t("community.newThread")}
                </Link>
              ) : (
                <SignInLink className="community-primary-button" next={newThread}>
                  <span aria-hidden="true">✎</span> {t("community.newThread")}
                </SignInLink>
              )}
              {viewer ? (
                <Link href="/community/notifications" className="community-quiet-button">
                  {t("community.notifications")}
                  {unread ? <span className="community-unread">{unread}</span> : null}
                </Link>
              ) : null}
              {admin ? (
                <Link href="/community/moderation" className="community-quiet-button">
                  {t("community.moderation")}
                  {moderation ? <span className="community-unread">{moderation}</span> : null}
                </Link>
              ) : null}
            </div>
          </div>
          <div className="community-hero-art" aria-hidden="true">
            <span>▣</span>
            <i />
            <i />
            <i />
          </div>
        </header>

        <div className="community-layout">
          <section className="community-stream" aria-label={t("community.title")}>
            <div className="community-filter-bar">
              <nav aria-label={t("community.viewsLabel")} className="community-view-tabs">
                {(
                  [
                    ["all", t("community.all")],
                    ["following", t("community.following")],
                    ["saved", t("community.saved")],
                  ] as const
                )
                  .filter(([value]) => value === "all" || viewer)
                  .map(([value, label]) => (
                    <Link
                      key={value}
                      href={communityHref(filters, { scope: value, page: "1" })}
                      aria-current={scope === value ? "page" : undefined}
                    >
                      {label}
                    </Link>
                  ))}
              </nav>
              <form action="/community" method="get" className="community-search-form">
                {game ? <input type="hidden" name="game" value={game.slug} /> : null}
                {author ? <input type="hidden" name="author" value={author.handle} /> : null}
                {kind ? <input type="hidden" name="kind" value={kind} /> : null}
                {topic ? <input type="hidden" name="topic" value={topic} /> : null}
                {scope !== "all" ? <input type="hidden" name="scope" value={scope} /> : null}
                {sort !== "active" ? <input type="hidden" name="sort" value={sort} /> : null}
                <span aria-hidden="true">⌕</span>
                <input
                  type="search"
                  name="q"
                  defaultValue={raw.q ?? ""}
                  placeholder={t("community.search")}
                  aria-label={t("community.search")}
                />
                <button type="submit" aria-label={t("community.search")}>
                  ↗
                </button>
              </form>
            </div>
            <nav className="community-chip-row" aria-label={t("community.kind")}>
              <Link
                href={communityHref(filters, { kind: "", page: "1" })}
                aria-current={!kind ? "page" : undefined}
              >
                {t("community.all")}
              </Link>
              {COMMUNITY_KINDS.map((value) => (
                <Link
                  key={value}
                  href={communityHref(filters, { kind: value, page: "1" })}
                  aria-current={kind === value ? "page" : undefined}
                >
                  {t(
                    value === "debate"
                      ? "community.kindDebate"
                      : value === "question"
                        ? "community.kindQuestion"
                        : value === "guide"
                          ? "community.kindGuide"
                          : "community.kindDiscovery",
                  )}
                </Link>
              ))}
            </nav>
            <div className="community-sort-row">
              <form action="/community" method="get" className="community-topic-filter">
                {game ? <input type="hidden" name="game" value={game.slug} /> : null}
                {author ? <input type="hidden" name="author" value={author.handle} /> : null}
                {kind ? <input type="hidden" name="kind" value={kind} /> : null}
                {scope !== "all" ? <input type="hidden" name="scope" value={scope} /> : null}
                {sort !== "active" ? <input type="hidden" name="sort" value={sort} /> : null}
                {raw.q ? <input type="hidden" name="q" value={raw.q.slice(0, 100)} /> : null}
                <label htmlFor="community-topic-filter">{t("community.topic")}</label>
                <select id="community-topic-filter" name="topic" defaultValue={topic ?? ""}>
                  <option value="">{t("community.all")}</option>
                  {COMMUNITY_TOPICS.map((value) => (
                    <option value={value} key={value}>
                      {t(
                        value === "general"
                          ? "community.topicGeneral"
                          : value === "lore"
                            ? "community.topicLore"
                            : value === "tips"
                              ? "community.topicTips"
                              : value === "easter_egg"
                                ? "community.topicEasterEgg"
                                : value === "builds"
                                  ? "community.topicBuilds"
                                  : "community.topicAchievements",
                      )}
                    </option>
                  ))}
                </select>
                <button type="submit" aria-label={t("community.showTopic")}>
                  ↗
                </button>
              </form>
              <div>
                {(
                  [
                    ["active", t("community.active")],
                    ["recent", t("community.recent")],
                    ["helpful", t("community.helpfulSort")],
                  ] as const
                ).map(([value, label]) => (
                  <Link
                    key={value}
                    href={communityHref(filters, { sort: value, page: "1" })}
                    aria-current={sort === value ? "page" : undefined}
                  >
                    {label}
                  </Link>
                ))}
              </div>
            </div>
            <h2 className="sr-only">{t("community.discussionReports")}</h2>
            {list.threads.length ? (
              <div className="community-thread-list">
                {list.threads.map((thread) => (
                  <ThreadCard key={thread.id} thread={thread} showGame={!game} />
                ))}
              </div>
            ) : (
              <div className="community-empty">
                <span aria-hidden="true">◇</span>
                <h2>{t(empty.title, { query: filters.q ?? "" })}</h2>
                <p>{t(empty.body)}</p>
                {empty.href ? <Link href={empty.href}>{t(empty.action)}</Link> : null}
              </div>
            )}
            <div className="community-pagination">
              {page > 1 ? (
                <Link href={communityHref(filters, { page: String(page - 1) })}>
                  ← {t("community.recent")}
                </Link>
              ) : null}
              {list.hasMore ? (
                <Link href={communityHref(filters, { page: String(page + 1) })}>
                  {t("community.loadMore")} →
                </Link>
              ) : null}
            </div>
          </section>
          <aside className="community-side-note">
            <span className="community-side-icon" aria-hidden="true">
              ✦
            </span>
            <p className="community-overline">{t("community.sideOverline")}</p>
            <h2>{t("community.sideTitle")}</h2>
            <p>{t("community.sideBody")}</p>
            <div className="community-side-rule" />
            <p className="community-side-small">{t("community.sideSmall")}</p>
          </aside>
        </div>
      </div>
    </PageTransition>
  );
}
