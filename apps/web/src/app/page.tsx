import {
  type GameSummary,
  getReviewLikes,
  listByStatus,
  listCommunityThreads,
  listFeed,
  listRecentReviews,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { ThreadCard } from "@/components/community/thread-card";
import { GameCard } from "@/components/game/game-card";
import { GameRow } from "@/components/game/game-row";
import { ActivityCard } from "@/components/save/activity-card";
import { ReviewCard } from "@/components/save/review-card";
import { ReviewLike } from "@/components/save/review-like";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { cachedHomeRows } from "@/lib/catalogue-cache";
import { communityAvailable } from "@/lib/community-availability";
import { dailyAvailable } from "@/lib/daily-availability";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";

export const metadata: Metadata = { alternates: { canonical: "/" } };

/** A titled, scrollable row of cards; the first few load immediately. */
function CardRow({ title, games, href }: { title: string; games: GameSummary[]; href?: string }) {
  if (games.length === 0) return null;
  return (
    <GameRow title={title} href={href}>
      {games.map((game, i) => (
        <li key={game.id} className="snap-start">
          <GameCard game={game} eager={i < 7} />
        </li>
      ))}
    </GameRow>
  );
}

function Hero({ covers }: { covers: GameSummary[] }) {
  return (
    <section className="notch relative overflow-hidden border border-line bg-surface/90 px-6 py-10 sm:px-10 sm:py-14">
      <div className="relative z-10 max-w-md">
        <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
          {t("brand.tagline")}
        </p>
        <h1 className="mt-3 text-4xl font-bold sm:text-5xl">{t("home.heroTitle")}</h1>
        <p className="mt-4 text-lg text-ink-muted">{t("home.heroBody")}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/sign-up" className={buttonClass("primary")}>
            {t("home.heroCta")}
          </Link>
          <Link href="/games" className={buttonClass("secondary")}>
            {t("home.heroBrowse")}
          </Link>
          {dailyAvailable() ? (
            <Link href="/daily" className={buttonClass("secondary")}>
              {t("home.dailyCta")}
            </Link>
          ) : null}
        </div>
      </div>
      {/* A fanned-out stack of cards, like a memory card's save slots. Decorative. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 -right-10 hidden -translate-y-1/2 md:block"
      >
        <div className="relative h-72 w-[26rem]">
          {covers.slice(0, 5).map((game, i) => (
            <div
              key={game.id}
              className="absolute top-0"
              style={{
                left: `${i * 4.6}rem`,
                transform: `rotate(${(i - 2) * 5}deg) translateY(${Math.abs(i - 2) * 10}px)`,
                zIndex: 5 - Math.abs(i - 2),
              }}
            >
              <div>
                <GameCard game={game} link={false} showStore={false} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function DailyFeature() {
  return (
    <section className="notch flex flex-wrap items-center justify-between gap-5 border border-line bg-surface px-6 py-5">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-signal-text">
          {t("nav.daily")}
        </p>
        <h2 className="mt-1 text-2xl font-bold">{t("home.dailyTitle")}</h2>
        <p className="mt-1 text-sm text-ink-muted">{t("home.dailyBody")}</p>
      </div>
      <Link href="/daily" className={buttonClass("primary")}>
        {t("home.dailyCta")}
      </Link>
    </section>
  );
}

export default async function HomePage() {
  const db = getDb();
  const viewer = await getViewer();
  const safety = socialAvailable();
  const [{ popular, fresh, topRated }, reviews, playing, feed, discussions] = await Promise.all([
    cachedHomeRows(),
    listRecentReviews(db, { limit: 6, viewerId: viewer?.id, safety }),
    viewer ? listByStatus(db, viewer.id, "playing", { limit: 12 }) : Promise.resolve([]),
    viewer ? listFeed(db, viewer.id, { limit: 6, safety }) : Promise.resolve([]),
    communityAvailable() ? listCommunityThreads(db, { limit: 3 }) : Promise.resolve(null),
  ]);
  const likes = safety
    ? await getReviewLikes(
        db,
        reviews.map((r) => r.saveId),
        viewer?.id,
      )
    : null;

  return (
    <PageTransition>
      <div className="space-y-12">
        {viewer && dailyAvailable() ? <DailyFeature /> : null}
        {viewer ? (
          <section>
            <SectionTitle
              action={
                <Link
                  href="/next"
                  className="inline-flex min-h-6 items-center text-sm text-ink-muted hover:text-ink"
                >
                  {t("picker.link")} →
                </Link>
              }
            >
              {t("home.nowPlaying")}
            </SectionTitle>
            {playing.length === 0 ? (
              <EmptyState
                title={t("home.nowPlayingEmptyTitle")}
                body={t("home.nowPlayingEmpty")}
                action={
                  <Link href="/games" className={buttonClass("secondary")}>
                    {t("home.heroBrowse")}
                  </Link>
                }
              />
            ) : (
              <ul className="flex gap-4 overflow-x-auto pb-2">
                {playing.map((g, _i) => (
                  <li key={g.id}>
                    <GameCard game={g} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <Hero covers={popular} />
        )}

        {viewer ? (
          <section>
            <SectionTitle
              action={
                feed.length > 0 ? null : (
                  <Link
                    href="/games"
                    className="text-sm font-semibold text-signal-text hover:underline"
                  >
                    {t("feed.findPeople")}
                  </Link>
                )
              }
            >
              {t("feed.title")}
            </SectionTitle>
            {feed.length === 0 ? (
              <p className="text-ink-muted">{t("feed.empty")}</p>
            ) : (
              <ul className="grid gap-4 md:grid-cols-2">
                {feed.map((item, _i) => (
                  <li key={item.saveId}>
                    <ActivityCard item={item} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        <CardRow title={t("home.popular")} games={popular} href="/games" />
        {discussions ? (
          <section className="community-home-section">
            <SectionTitle
              action={
                <Link
                  href="/community"
                  className="text-sm font-semibold text-signal-text hover:underline"
                >
                  {t("home.seeAll")} →
                </Link>
              }
            >
              {t("community.title")}
            </SectionTitle>
            {discussions.threads.length ? (
              <div className="community-thread-list">
                {discussions.threads.map((thread) => (
                  <ThreadCard key={thread.id} thread={thread} />
                ))}
              </div>
            ) : (
              <div className="community-home-prompt">
                <span aria-hidden="true">✎</span>
                <p>{t("community.emptyBody")}</p>
                <Link href="/community">{t("community.newThread")} →</Link>
              </div>
            )}
          </section>
        ) : null}
        <CardRow title={t("home.newReleases")} games={fresh} href="/games?sort=newest" />
        <CardRow title={t("home.topRated")} games={topRated} href="/games?sort=rating" />

        {reviews.length > 0 ? (
          <section>
            <SectionTitle>{t("home.recentReviews")}</SectionTitle>
            <ul className="grid gap-4 md:grid-cols-2">
              {reviews.map((r, _i) => (
                <li key={r.saveId}>
                  <ReviewCard
                    review={r}
                    showGame
                    like={
                      likes ? (
                        <ReviewLike
                          saveId={r.saveId}
                          author={r.author}
                          likes={likes.get(r.saveId)}
                          viewer={viewer}
                        />
                      ) : null
                    }
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </PageTransition>
  );
}
