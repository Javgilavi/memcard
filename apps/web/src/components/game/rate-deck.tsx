"use client";

import type { GameToRate } from "@memcard/core";
import { formatBlocks } from "@memcard/core/ratings";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { rateGameAction } from "@/app/rate/actions";
import Link from "@/components/ui/link";
import { formatMinutes } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { addRateSkip, RATE_SKIPS_COOKIE, RATE_SKIPS_SECONDS } from "@/lib/rate-skips";
import { EmptyState } from "../ui/empty-state";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";
import { GameCard } from "./game-card";
import { RatingSlider } from "./rating-input";

/** How many of the next cards peek out from behind the one to rate. */
const BEHIND = 2;

/**
 * What this browser has rated (or skipped: 0) since the site was loaded, by player and game. Coming
 * back to the page with the browser's Back shows the games it came with the first time.
 */
const earlier = new Map<string, number>();

/** Leaves the skipped game out for a while. */
function rememberSkip(gameId: string) {
  const now = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${RATE_SKIPS_COOKIE}=`))
    ?.slice(RATE_SKIPS_COOKIE.length + 1);
  // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing in Safari before 18.4
  document.cookie = `${RATE_SKIPS_COOKIE}=${addRateSkip(now, gameId)}; Path=/; Max-Age=${RATE_SKIPS_SECONDS}; SameSite=Lax`;
}

/**
 * A pile of games to rate. A tap on the blocks rates the one on top and moves on at once, while
 * the rating is saved behind; Back returns to change it. With the keyboard: arrows, then Enter.
 */
export function RateDeck({
  games,
  total,
  handle,
}: {
  games: GameToRate[];
  /** With the ones that didn't fit in this batch. */
  total: number;
  handle: string;
}) {
  const key = (game: GameToRate) => `${handle}/${game.id}`;
  const [place, setPlace] = useState(() => {
    const first = games.findIndex((game) => !earlier.has(key(game)));
    return first === -1 ? games.length : first;
  });
  const [given, setGiven] = useState(() => {
    const ratings: Record<string, number> = {};
    for (const game of games) {
      const rating = earlier.get(key(game));
      if (rating) ratings[game.id] = rating;
    }
    return ratings;
  });
  /** Chosen with the keyboard and not saved yet. */
  const [draft, setDraft] = useState<number | null>(null);
  const [said, setSaid] = useState("");
  const [loading, startLoading] = useTransition();
  const [, startSaving] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const end = useRef<HTMLDivElement>(null);

  const game = games[place];
  const rated = Object.keys(given).length;
  const left = total - games.length;

  // The buttons that had the focus are gone at the end of the pile.
  useEffect(() => {
    if (!game) end.current?.focus();
  }, [game]);

  function go(to: number, message = "") {
    const next = games[to];
    setPlace(to);
    setDraft(null);
    setSaid([message, next ? t("rate.now", { title: next.title }) : ""].filter(Boolean).join(" "));
  }

  function rate(rating: number) {
    if (!game) return;
    if (given[game.id] !== rating) {
      setGiven((all) => ({ ...all, [game.id]: rating }));
      earlier.set(key(game), rating);
      startSaving(async () => {
        const failure = await rateGameAction(game.id, rating)
          .then((state) => (state?.ok ? null : (state?.message ?? "")))
          .catch(() => t("rate.offline"));
        if (failure === null) return;
        setGiven(({ [game.id]: _, ...others }) => others);
        earlier.delete(key(game));
        toast(t("rate.failed", { title: game.title, reason: failure }).trim(), "error");
      });
    }
    go(place + 1, t("rate.said", { title: game.title, blocks: formatBlocks(rating) }));
  }

  if (!game)
    return (
      <div ref={end} tabIndex={-1} className="outline-none">
        <EmptyState
          title={rated > 0 ? tn("rate.doneTitle", rated) : t("rate.noneTitle")}
          body={left > 0 ? tn("rate.left", left) : t("rate.doneBody")}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {left > 0 ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => startLoading(() => router.refresh())}
                  className={buttonClass("primary")}
                >
                  {t("rate.more")}
                </button>
              ) : null}
              <Link href="/for-you" className={buttonClass(left > 0 ? "secondary" : "primary")}>
                {t("rate.toForYou")}
              </Link>
              <Link
                href={`/u/${encodeURIComponent(handle)}/stats`}
                className={buttonClass("secondary")}
              >
                {t("rate.toStats")}
              </Link>
            </div>
          }
        />
      </div>
    );

  const value = draft ?? given[game.id] ?? 0;
  return (
    <section aria-label={t("rate.title")} className="space-y-4 sm:space-y-5">
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      <div className="flex items-center gap-3">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10" aria-hidden="true">
          <span
            className="block h-full rounded-full bg-signal transition-[width] duration-300"
            style={{ width: `${(place / total) * 100}%` }}
          />
        </span>
        <span className="font-mono text-xs text-ink-muted">
          {t("rate.place", { place: place + 1, total })}
        </span>
      </div>

      <ul className="rate-deck relative mx-auto w-fit pt-5">
        {games.slice(Math.max(0, place - 1), place + BEHIND + 1).map((card) => {
          const depth = games.indexOf(card) - place;
          return (
            <li
              key={card.id}
              data-depth={depth}
              data-rated={given[card.id] ? "" : undefined}
              aria-hidden={depth === 0 ? undefined : true}
              inert={depth !== 0}
              className={depth === 0 ? "relative" : "absolute inset-x-0 top-5"}
            >
              <GameCard game={card} size="pile" link={false} showStore={false} eager />
            </li>
          );
        })}
      </ul>

      {/* As tall with a title of two lines: the blocks mustn't move under the player's finger. */}
      <div className="flex h-17 flex-col justify-center text-center">
        <h2 className="line-clamp-2 font-game text-xl leading-tight">{game.title}</h2>
        <p className="mt-0.5 font-mono text-xs text-ink-muted">
          {game.minutes ? t("rate.played", { time: formatMinutes(game.minutes) }) : null}
        </p>
      </div>

      <div className="flex justify-center">
        <RatingSlider
          large
          value={value}
          onChange={setDraft}
          onPick={rate}
          onEnter={() => value > 0 && rate(value)}
        />
      </div>

      <div className="flex justify-center gap-2">
        <button
          type="button"
          disabled={place === 0}
          onClick={() => go(place - 1)}
          className={buttonClass("secondary")}
        >
          {t("rate.back")}
        </button>
        {draft ? (
          <button type="button" onClick={() => rate(draft)} className={buttonClass("primary")}>
            {t("rate.save")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (!given[game.id]) {
                rememberSkip(game.id);
                earlier.set(key(game), 0);
              }
              go(place + 1);
            }}
            className={buttonClass("secondary")}
          >
            {given[game.id] ? t("rate.next") : t("rate.skip")}
          </button>
        )}
      </div>
    </section>
  );
}
