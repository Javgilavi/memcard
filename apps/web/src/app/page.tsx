import {
  type GameSummary,
  listByStatus,
  listFeed,
  listNewReleases,
  listPopularGames,
  listRecentReviews,
  listTopRated,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import Link from "next/link";
import type { CSSProperties } from "react";
import { GameCard } from "@/components/game/game-card";
import { GameRow } from "@/components/game/game-row";
import { ActivityCard } from "@/components/save/activity-card";
import { ReviewCard } from "@/components/save/review-card";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";

/** A row of cards. `morph` only on the first row, so each game name is unique on the page. */
function CardRow({
  title,
  games,
  href,
  morph = false,
}: {
  title: string;
  games: GameSummary[];
  href?: string;
  morph?: boolean;
}) {
  if (games.length === 0) return null;
  return (
    <GameRow title={title} href={href}>
      {games.map((game, i) => (
        <li key={game.id} className="snap-start" style={{ "--i": i } as CSSProperties}>
          <GameCard game={game} morph={morph} />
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
              className="stagger absolute top-0"
              style={{
                left: `${i * 4.6}rem`,
                transform: `rotate(${(i - 2) * 5}deg) translateY(${Math.abs(i - 2) * 10}px)`,
                zIndex: 5 - Math.abs(i - 2),
              }}
            >
              <div style={{ "--i": i } as CSSProperties}>
                <GameCard game={game} link={false} showStore={false} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default async function HomePage() {
  const db = getDb();
  const viewer = await getViewer();
  const [popular, fresh, topRated, reviews, playing, feed] = await Promise.all([
    listPopularGames(db, 18),
    listNewReleases(db, 18),
    listTopRated(db, 18),
    listRecentReviews(db, 6),
    viewer ? listByStatus(db, viewer.id, "playing", { limit: 12 }) : Promise.resolve([]),
    viewer ? listFeed(db, viewer.id, { limit: 6 }) : Promise.resolve([]),
  ]);

  return (
    <PageTransition>
      <div className="space-y-12">
        {viewer ? (
          <section>
            <SectionTitle>{t("home.nowPlaying")}</SectionTitle>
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
              <ul className="stagger flex gap-4 overflow-x-auto pb-2">
                {playing.map((g, i) => (
                  <li key={g.id} style={{ "--i": i } as CSSProperties}>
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
              <ul className="stagger grid gap-4 md:grid-cols-2">
                {feed.map((item, i) => (
                  <li key={item.saveId} style={{ "--i": i } as CSSProperties}>
                    <ActivityCard item={item} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        <CardRow title={t("home.popular")} games={popular} href="/games" morph />
        <CardRow title={t("home.newReleases")} games={fresh} href="/games?sort=newest" />
        <CardRow title={t("home.topRated")} games={topRated} href="/games?sort=rating" />

        {reviews.length > 0 ? (
          <section>
            <SectionTitle>{t("home.recentReviews")}</SectionTitle>
            <ul className="stagger grid gap-4 md:grid-cols-2">
              {reviews.map((r, i) => (
                <li key={r.saveId} style={{ "--i": i } as CSSProperties}>
                  <ReviewCard review={r} showGame />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </PageTransition>
  );
}
