import {
  blocksToRating,
  formatAverage,
  formatBlocks,
  listGamesRated,
  listRatingTiers,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { GameCard, GameGrid } from "@/components/game/game-card";
import { RateNudge } from "@/components/game/rate-nudge";
import { RatingBlocks } from "@/components/game/rating-blocks";
import { DiaryViews } from "@/components/profile/diary-views";
import { ProfileBar } from "@/components/profile/profile-bar";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { Pager } from "@/components/ui/pager";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition } from "@/components/ui/transitions";
import { t, tn } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { countViewerToRate } from "@/lib/to-rate";
import { loadProfile } from "../load";

type Props = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ blocks?: string; page?: string }>;
};

/** How many games each rating shows before "+12". */
const EACH = 23;
const PAGE_SIZE = 60;

const pathOf = (handle: string) => `/u/${encodeURIComponent(handle)}/ratings`;

/** `?blocks=4.5` asks for all the games with one rating. */
function ratingFrom(blocks: string | undefined) {
  const rating = blocksToRating(Number(blocks));
  return rating >= 1 && rating <= 10 ? rating : null;
}

const loadTiers = cache((userId: string) => listRatingTiers(getDb(), userId, { each: EACH }));

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  if (!profile) return {};
  const title = t("ratings.title", { name: profile.name });
  const path = pathOf(profile.handle);
  const tiers = await loadTiers(profile.id);
  const summary = tiers.length > 0 ? summaryOf(tiers) : t("ratings.emptyBody");
  return {
    title,
    description: summary,
    alternates: { canonical: path },
    robots: tiers.length === 0 || (await searchParams).blocks ? { index: false } : undefined,
    openGraph: { ...openGraphBase, title, description: summary, url: path },
  };
}

function summaryOf(tiers: Awaited<ReturnType<typeof loadTiers>>) {
  const count = tiers.reduce((sum, tier) => sum + tier.total, 0);
  const points = tiers.reduce((sum, tier) => sum + tier.total * tier.rating, 0);
  return tn("ratings.summary", count, { average: formatAverage(points / count) ?? "" });
}

/** Every game a player has rated, from five blocks down, like a tier list that makes itself. Public. */
export default async function RatingsPage({ params, searchParams }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const query = firstValues(await searchParams);
  const rating = ratingFrom(query.blocks);
  const [tiers, toRate] = await Promise.all([
    loadTiers(profile.id),
    getViewer().then((viewer) => (viewer?.id === profile.id ? countViewerToRate(viewer.id) : 0)),
  ]);
  const { name, handle } = profile;
  return (
    <PageTransition>
      <article className="space-y-6">
        <ProfileBar profile={profile} />
        <DiaryViews handle={handle} active="ratings" />
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">{t("ratings.title", { name })}</h1>
            {tiers.length > 0 ? <p className="mt-1 text-ink-muted">{summaryOf(tiers)}</p> : null}
          </div>
          {tiers.length > 0 ? (
            <ShareButton path={pathOf(handle)} text={t("ratings.title", { name })} />
          ) : null}
        </header>

        {tiers.length === 0 ? (
          <EmptyState title={t("ratings.emptyTitle")} body={t("ratings.emptyBody")} />
        ) : rating ? (
          <OneRating
            profile={profile}
            rating={rating}
            total={tiers.find((tier) => tier.rating === rating)?.total ?? 0}
            page={Math.max(1, Math.min(1000, Math.trunc(Number(query.page)) || 1))}
          />
        ) : (
          <ol className="border border-line bg-surface">
            {tiers.map((tier) => (
              <li
                key={tier.rating}
                className="grid grid-cols-[4rem_minmax(0,1fr)] border-line not-last:border-b sm:grid-cols-[7rem_minmax(0,1fr)]"
              >
                <Tier rating={tier.rating} total={tier.total} />
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-2 p-2 sm:grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] sm:gap-3 sm:p-3">
                  {tier.games.map((game) => (
                    <li key={game.id}>
                      <GameCard game={game} size="tile" />
                    </li>
                  ))}
                  {tier.total > tier.games.length ? (
                    <li className="flex">
                      <Link
                        href={`?blocks=${tier.rating / 2}`}
                        aria-label={t("ratings.moreLabel", { blocks: formatBlocks(tier.rating) })}
                        className="notch-sm flex min-h-16 flex-1 items-center justify-center border border-line bg-paper font-mono text-sm font-semibold hover:border-signal hover:text-signal-text"
                      >
                        {t("ratings.more", { count: tier.total - tier.games.length })}
                      </Link>
                    </li>
                  ) : null}
                </ul>
              </li>
            ))}
          </ol>
        )}
        {rating ? null : <RateNudge count={toRate} />}
      </article>
    </PageTransition>
  );
}

/** What a row holds, in a colour that fades with the rating; it stays in sight along a tall row. */
function Tier({ rating, total }: { rating: number; total: number }) {
  return (
    <div className="relative border-r border-line">
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-signal/20"
        style={{ opacity: rating / 10 }}
      />
      <div className="sticky top-16 flex flex-col items-center gap-1 px-1 py-5 text-center sm:py-9">
        <h2 className="flex flex-col items-center gap-1">
          <span
            aria-hidden="true"
            className="font-display text-2xl leading-none font-bold sm:text-4xl"
          >
            {formatBlocks(rating)}
          </span>
          <RatingBlocks rating={rating} size="xs" />
        </h2>
        <span className="font-mono text-[11px]">{tn("ratings.games", total)}</span>
      </div>
    </div>
  );
}

/** All the games with one rating, page by page. */
async function OneRating({
  profile,
  rating,
  total,
  page,
}: {
  profile: { id: string; name: string; handle: string };
  rating: number;
  total: number;
  page: number;
}) {
  const offset = (page - 1) * PAGE_SIZE;
  const games = await listGamesRated(getDb(), profile.id, rating, { limit: PAGE_SIZE, offset });
  // None with this rating (any more), or a page past the end.
  if (games.length === 0) redirect(pathOf(profile.handle));
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
        <h2 className="text-xl font-bold">
          {t("ratings.tierTitle", { name: profile.name, blocks: formatBlocks(rating) })}
        </h2>
        <Link
          href={pathOf(profile.handle)}
          className="text-sm font-semibold text-signal-text hover:underline"
        >
          {t("ratings.all")}
        </Link>
      </div>
      <GameGrid games={games} />
      <Pager
        page={page}
        more={offset + games.length < total}
        href={(to) => `?blocks=${rating / 2}&page=${to}`}
        shown={{ from: offset + 1, to: offset + games.length, total }}
      />
    </section>
  );
}
