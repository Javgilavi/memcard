import {
  type GameSummary,
  gamesFriendsLove,
  listLeftInSeries,
  listRecommended,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { GameCard } from "@/components/game/game-card";
import { GameRow } from "@/components/game/game-row";
import { SeriesUnderCard } from "@/components/game/left-in-series";
import { RateNudge } from "@/components/game/rate-nudge";
import { SuggestedGame } from "@/components/game/suggested-game";
import { BrowseTabs } from "@/components/layout/browse-tabs";
import { FriendsUnderCard } from "@/components/people/friends-playing";
import { RecommendedUnderCard } from "@/components/people/recommended-by";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { cachedHomeRows } from "@/lib/catalogue-cache";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { becauseOf, pickedInRows } from "@/lib/suggestions";
import { countViewerToRate } from "@/lib/to-rate";

export const metadata: Metadata = { title: t("forYou.title"), robots: { index: false } };

/**
 * Games for the player: recommended to them, loved by people they follow, missing from the series
 * they play, and like the ones they love.
 */
export default async function ForYouPage() {
  const viewer = await requireViewer("/for-you");
  const safety = socialAvailable();
  const [recommended, friendsLove, inSeries, similar, toRate] = await Promise.all([
    safety ? listRecommended(getDb(), viewer.id) : Promise.resolve([]),
    gamesFriendsLove(getDb(), viewer.id, { safety }),
    listLeftInSeries(getDb(), viewer.id, { safety }),
    pickedInRows(viewer.id),
    countViewerToRate(viewer.id),
  ]);
  // Each game once: a recommended one there, one that friends love with them.
  const above = new Set(recommended.map(({ game }) => game.id));
  const loved = friendsLove.filter(({ game }) => !above.has(game.id));
  for (const { game } of loved) above.add(game.id);
  const left = inSeries.filter(({ game }) => !above.has(game.id));
  for (const { game } of left) above.add(game.id);
  const rows = similar
    .map((row) => ({ ...row, games: row.games.filter((game) => !above.has(game.id)) }))
    .filter((row) => row.games.length > 0);
  const nothing = recommended.length + loved.length + left.length + rows.length === 0;
  const popular = nothing ? (await cachedHomeRows()).popular.games : [];

  const list = Date.now();
  const card = (game: GameSummary, under?: ReactNode, within?: string) => (
    <li key={game.id} className="w-32 shrink-0 snap-start sm:w-36">
      <SuggestedGame gameId={game.id} title={game.title} list={list}>
        <GameCard game={game} within={within} />
        {under}
      </SuggestedGame>
    </li>
  );

  return (
    <PageTransition>
      <div className="space-y-9">
        <div className="space-y-6">
          <BrowseTabs active="forYou" />
          <header>
            <h1 className="text-4xl font-bold">{t("forYou.title")}</h1>
            <p className="mt-1 max-w-2xl text-ink-muted">{t("forYou.lead")}</p>
          </header>
          {nothing ? null : <RateNudge count={toRate} />}
        </div>

        {nothing ? (
          <>
            <EmptyState
              title={t("forYou.emptyTitle")}
              body={t("forYou.emptyBody")}
              action={
                <Link href={toRate > 0 ? "/rate" : "/start"} className={buttonClass("primary")}>
                  {toRate > 0 ? t("rate.title") : t("start.link")}
                </Link>
              }
            />
            <GameRow title={t("home.popular")} href="/games">
              {popular.map((game) => card(game))}
            </GameRow>
          </>
        ) : null}

        {recommended.length > 0 ? (
          <GameRow title={t("recommend.row")}>
            {recommended.map(({ game, by }) => card(game, <RecommendedUnderCard people={by} />))}
          </GameRow>
        ) : null}

        {loved.length > 0 ? (
          <GameRow title={t("forYou.friendsLove")}>
            {loved.map(({ game, friends }) => card(game, <FriendsUnderCard friends={friends} />))}
          </GameRow>
        ) : null}

        {left.length > 0 ? (
          <GameRow title={t("forYou.series")}>
            {left.map(({ game, series }) =>
              card(game, <SeriesUnderCard series={series} />, series.name),
            )}
          </GameRow>
        ) : null}

        {rows.map(({ because, games }) => (
          <GameRow key={because.id} title={becauseOf(because)}>
            {games.map((game) => card(game))}
          </GameRow>
        ))}
      </div>
    </PageTransition>
  );
}
