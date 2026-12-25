"use client";

import type { GameSummary } from "@memcard/core";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { moreStartersAction, type PlayedAs, savePlayedAction } from "@/app/start/actions";
import Link from "@/components/ui/link";
import { t, tn } from "@/lib/i18n";
import { EAGER_IN_GRID, GameCard } from "../game/game-card";
import { buttonClass, Input, Label } from "../ui/primitives";
import { useToast } from "../ui/toast";

const WAYS = ["finished", "playing", "dropped"] as const satisfies PlayedAs[];

/** What the search finds for some text, or null while there's nothing to look for. */
function useSearch(text: string) {
  const [found, setFound] = useState<{ text: string; games: GameSummary[] } | null>(null);
  const query = text.trim();
  useEffect(() => {
    if (query.length < 2) return setFound(null);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/v1/games/search?q=${encodeURIComponent(query)}&limit=12`,
          { signal: controller.signal },
        );
        if (!response.ok) return;
        const { games } = (await response.json()) as { games: GameSummary[] };
        setFound({ text: query, games });
      } catch {
        // Another letter came first, or there's no connection: what's there stays.
      }
    }, 200);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query]);
  return query.length < 2 ? null : found;
}

/**
 * Well-known games to tap the ones they've played: each tap puts one in, as finished unless they
 * say otherwise, and all of them are saved together. The next games are chosen by those.
 */
export function PickPlayed({ first }: { first: GameSummary[] }) {
  const [games, setGames] = useState(first);
  const [played, setPlayed] = useState<ReadonlyMap<string, PlayedAs>>(new Map());
  const [text, setText] = useState("");
  const [said, setSaid] = useState("");
  const [ended, setEnded] = useState(first.length === 0);
  const [loading, startLoading] = useTransition();
  const [saving, startSaving] = useTransition();
  const found = useSearch(text);
  const toast = useToast();
  const router = useRouter();

  function set(gameId: string, as: PlayedAs | null) {
    setPlayed((before) => {
      const after = new Map(before);
      if (as) after.set(gameId, as);
      else after.delete(gameId);
      return after;
    });
  }

  const more = () =>
    startLoading(async () => {
      try {
        const next = await moreStartersAction(
          [...played.keys()],
          games.map(({ id }) => id),
        );
        const here = new Set(games.map(({ id }) => id));
        const fresh = next.filter(({ id }) => !here.has(id));
        setGames([...games, ...fresh]);
        setEnded(fresh.length === 0);
        setSaid(tn("start.added", fresh.length));
      } catch {
        toast(t("start.offline"), "error");
      }
    });

  const save = () =>
    startSaving(async () => {
      const state = await savePlayedAction(
        [...played].map(([gameId, status]) => ({ gameId, status })),
      ).catch(() => ({ ok: false, message: t("start.offline") }));
      if (!state?.ok) return toast(state?.message ?? t("errors.generic"), "error");
      // The ones they're still playing aren't asked about yet.
      router.push([...played.values()].some((as) => as !== "playing") ? "/rate" : "/");
    });

  const list = found?.games ?? games;
  return (
    <>
      <div className="mt-6 max-w-sm">
        <Label htmlFor="start-search">{t("start.search")}</Label>
        <Input
          id="start-search"
          type="search"
          value={text}
          autoComplete="off"
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <p aria-live="polite" className="sr-only">
        {found ? tn("start.found", found.games.length) : said}
      </p>
      {found && found.games.length === 0 ? (
        <p className="mt-6 text-ink-muted">{t("start.nothing", { text: found.text })}</p>
      ) : null}
      <ul
        aria-label={t("start.games")}
        className="mt-6 grid grid-cols-3 gap-3 sm:grid-cols-4 sm:gap-4 md:grid-cols-5 lg:grid-cols-6"
      >
        {list.map((game, place) => (
          <Game
            key={game.id}
            game={game}
            as={played.get(game.id) ?? null}
            onChange={(as) => set(game.id, as)}
            eager={place < EAGER_IN_GRID}
          />
        ))}
      </ul>
      {found || ended ? null : (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            disabled={loading}
            onClick={more}
            className={buttonClass("secondary")}
          >
            {loading ? t("start.loading") : t("start.more")}
          </button>
        </div>
      )}
      {/* Always in sight: how many there are, and the way on. */}
      <div className="sticky bottom-20 z-10 mt-6 flex justify-center sm:bottom-6">
        <div className="notch flex items-center gap-4 border border-line bg-surface px-4 py-3 shadow-lg">
          <p role="status" className="font-mono text-xs sm:text-sm">
            {played.size > 0 ? tn("start.chosen", played.size) : t("start.none")}
          </p>
          {played.size > 0 ? (
            <button
              type="button"
              disabled={saving}
              onClick={save}
              className={buttonClass("primary", "px-3 py-1.5 whitespace-nowrap")}
            >
              {t("start.save")}
            </button>
          ) : (
            <Link href="/" className={buttonClass("secondary", "px-3 py-1.5 whitespace-nowrap")}>
              {t("start.skip")}
            </Link>
          )}
        </div>
      </div>
    </>
  );
}

function Game({
  game,
  as,
  onChange,
  eager,
}: {
  game: GameSummary;
  as: PlayedAs | null;
  onChange: (as: PlayedAs | null) => void;
  eager: boolean;
}) {
  return (
    <li>
      <label className="relative block cursor-pointer rounded-sm outline-offset-3 outline-signal transition-transform has-checked:outline-3 has-focus-visible:outline-3 has-focus-visible:outline-ink active:scale-97">
        <input
          type="checkbox"
          aria-label={t("start.played", { title: game.title })}
          checked={as !== null}
          onChange={(event) => onChange(event.target.checked ? "finished" : null)}
          className="sr-only"
        />
        <GameCard game={game} size="pick" link={false} showStore={false} eager={eager} />
        {as ? (
          <span
            aria-hidden="true"
            className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-signal text-on-signal"
          >
            <svg
              viewBox="0 0 16 16"
              className="size-4"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
            >
              <path d="M3 8.5l3.2 3.2L13 5" strokeWidth="2.2" />
            </svg>
          </span>
        ) : null}
      </label>
      {/* As tall with and without it, or the games below would jump away from the finger. */}
      <div className="mt-2 h-8">
        {as ? (
          <select
            aria-label={t("start.how", { title: game.title })}
            value={as}
            onChange={(event) => onChange(event.target.value as PlayedAs)}
            className="h-8 w-full rounded-sm border border-line bg-surface pl-1 text-xs text-ink"
          >
            {WAYS.map((way) => (
              <option key={way} value={way}>
                {t(`status.${way}`)}
              </option>
            ))}
          </select>
        ) : (
          <p className="line-clamp-2 text-center text-xs leading-tight text-ink-muted">
            {game.title}
          </p>
        )}
      </div>
    </li>
  );
}
