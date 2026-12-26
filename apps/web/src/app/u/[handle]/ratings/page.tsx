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
import { FirstGames } from "@/components/game/first-games";
import { GameGrid } from "@/components/game/game-card";
import { RateNudge } from "@/components/game/rate-nudge";
import { RatingRows } from "@/components/game/rating-rows";
import { DiaryViews } from "@/components/profile/diary-views";
import { ProfileBar } from "@/components/profile/profile-bar";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { Pager } from "@/components/ui/pager";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition } from "@/components/ui/transitions";
import { t, tn } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { firstValues, pageNumber } from "@/lib/search-params";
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
  if (!profile) return MISSING;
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
  const isMe = (await getViewer())?.id === profile.id;
  const [tiers, toRate] = await Promise.all([
    loadTiers(profile.id),
    isMe ? countViewerToRate(profile.id) : 0,
  ]);
  const { name, handle } = profile;
  return (
    <PageTransition>
      <article className="space-y-6">
        <ProfileBar profile={profile} />
        <DiaryViews handle={handle} active="ratings" />
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold sm:text-3xl">{t("ratings.title", { name })}</h1>
            {tiers.length > 0 ? <p className="mt-1 text-ink-muted">{summaryOf(tiers)}</p> : null}
          </div>
          {tiers.length > 0 ? (
            <ShareButton path={pathOf(handle)} text={t("ratings.title", { name })} />
          ) : null}
        </header>

        {tiers.length === 0 ? (
          <EmptyState
            title={t("ratings.emptyTitle")}
            body={t("ratings.emptyBody")}
            action={isMe ? <FirstGames toRate={toRate} /> : undefined}
          />
        ) : rating ? (
          <OneRating
            profile={profile}
            rating={rating}
            total={tiers.find((tier) => tier.rating === rating)?.total ?? 0}
            page={pageNumber(query.page)}
          />
        ) : (
          <RatingRows tiers={tiers} moreHref={(rating) => `?blocks=${rating / 2}`} />
        )}
        {rating || tiers.length === 0 ? null : <RateNudge count={toRate} />}
      </article>
    </PageTransition>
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
