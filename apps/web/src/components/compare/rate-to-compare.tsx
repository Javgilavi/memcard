"use client";

import type { GameSummary } from "@memcard/core";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { rateToCompareAction } from "@/app/u/[handle]/compare/actions";
import { t } from "@/lib/i18n";
import { whyUnanswered } from "@/lib/unanswered";
import { GameCard } from "../game/game-card";
import { ratedEarlier, ratedKey } from "../game/rated-earlier";
import { RatingSlider } from "../game/rating-input";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";
import { useSend } from "../ui/use-send";

/**
 * Games someone else rated, to rate here until there are enough in common for a match: a new
 * player gets there in a minute, without going from page to page.
 */
export function RateToCompare({
  games,
  handle,
  shared,
  needed,
}: {
  games: GameSummary[];
  /** Who rates them. */
  handle: string;
  /** Games both have rated already. */
  shared: number;
  needed: number;
}) {
  const [given, setGiven] = useState(() => {
    const ratings: Record<string, number> = {};
    for (const game of games) {
      const rating = ratedEarlier.get(ratedKey(handle, game.id));
      if (rating) ratings[game.id] = rating;
    }
    return ratings;
  });
  const [, send] = useSend();
  const [loading, load] = useSend();
  const toast = useToast();
  const router = useRouter();
  const done = Math.min(shared + Object.keys(given).length, needed);

  function rate(game: GameSummary, rating: number) {
    const before = given[game.id];
    if (rating === before) return;
    setGiven((all) => ({ ...all, [game.id]: rating }));
    ratedEarlier.set(ratedKey(handle, game.id), rating);
    send(async () => {
      const failure = await rateToCompareAction(game.id, rating)
        .then((state) => (state?.ok ? null : (state?.message ?? "")))
        .catch(whyUnanswered);
      if (failure === null) return;
      setGiven(({ [game.id]: _, ...others }) =>
        before ? { ...others, [game.id]: before } : others,
      );
      ratedEarlier.delete(ratedKey(handle, game.id));
      toast(t("rate.failed", { title: game.title, reason: failure }).trim(), "error");
    });
  }

  return (
    <div className="mt-4">
      <ul className="divide-y divide-line border-y border-line">
        {games.map((game) => (
          <li key={game.id} className="flex items-center gap-4 py-3">
            <GameCard game={game} size="sm" link={false} />
            <div className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
              <p className="font-game text-[15px] leading-snug">
                {game.title}
                {game.firstReleasedOn ? (
                  <span className="ml-2 font-mono text-xs text-ink-muted">
                    {game.firstReleasedOn.slice(0, 4)}
                  </span>
                ) : null}
              </p>
              <div className="mt-2 flex sm:mt-0 sm:shrink-0">
                <RatingSlider
                  label={t("compare.rate", { title: game.title })}
                  value={given[game.id] ?? 0}
                  onChange={(rating) => rating && rate(game, rating)}
                />
              </div>
            </div>
          </li>
        ))}
      </ul>
      {/* Always in sight: it says how many are left, and then opens the match. */}
      <div className="sticky bottom-20 z-10 mt-4 flex justify-center sm:bottom-6">
        <div className="notch flex items-center gap-4 border border-line bg-surface px-4 py-3 shadow-lg">
          <p role="status" className="font-mono text-xs sm:text-sm">
            {t("compare.progress", { done, needed })}
          </p>
          <button
            type="button"
            disabled={done < needed || loading}
            onClick={() =>
              load(() => {
                router.refresh();
                window.scrollTo({ top: 0 });
              })
            }
            className={buttonClass("primary", "px-3 py-1.5 whitespace-nowrap")}
          >
            {t("compare.reveal")}
          </button>
        </div>
      </div>
    </div>
  );
}
