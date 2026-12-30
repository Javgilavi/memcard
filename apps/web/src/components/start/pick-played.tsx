"use client";

import type { Console, GameSummary } from "@memcard/core";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { moreStartersAction, type PlayedAs, savePlayedAction } from "@/app/start/actions";
import Link from "@/components/ui/link";
import { t, tn } from "@/lib/i18n";
import { BringTicks } from "../checklists/bring-ticks";
import { EAGER_IN_GRID } from "../game/game-card";
import { buttonClass, Input, Label } from "../ui/primitives";
import { ScrollRow } from "../ui/scroll-row";
import { useSend } from "../ui/use-send";
import { PlayedTile } from "./played-tile";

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

/** Games to choose from, for one console or for all of them, and whether there are no more. */
interface Choice {
  games: GameSummary[];
  ended: boolean;
}

/**
 * Well-known games to tap the ones they've played: each tap puts one in, as finished unless they
 * say otherwise, and all of them are saved together. The next games are chosen by those. Or the
 * ones for a console they had, which is how people remember what they played.
 */
export function PickPlayed({
  first,
  on,
  consoles,
}: {
  first: GameSummary[];
  /** The console the first ones are for. */
  on?: Console;
  consoles: Console[];
}) {
  /** The console they tapped last. Until its games are here, the ones they were looking at stay. */
  const [wanted, setWanted] = useState<Console | "all">(on ?? "all");
  const [before, setBefore] = useState(wanted);
  const [choices, setChoices] = useState<Partial<Record<Console | "all", Choice>>>({
    [on ?? "all"]: { games: first, ended: first.length === 0 },
  });
  const shown = choices[wanted] ? wanted : before;
  const { games, ended } = choices[shown] ?? { games: [], ended: true };
  const [played, setPlayed] = useState<ReadonlyMap<string, PlayedAs>>(new Map());
  /** Ticked in a checklist before they had an account: in their library since a moment ago. */
  const [brought, setBrought] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [said, setSaid] = useState("");
  const [loading, load] = useSend();
  const [saving, send] = useSend();
  const found = useSearch(text);
  const router = useRouter();

  function set(gameId: string, as: PlayedAs | null) {
    setPlayed((before) => {
      const after = new Map(before);
      if (as) after.set(gameId, as);
      else after.delete(gameId);
      return after;
    });
  }

  /** More games for what's chosen, or the first ones for another console. */
  const more = (of = shown) =>
    load(
      async () => {
        const already = choices[of]?.games ?? [];
        const next = await moreStartersAction(
          [...played.keys()],
          already.map(({ id }) => id),
          of === "all" ? undefined : of,
        );
        const here = new Set(already.map(({ id }) => id));
        const fresh = next.filter(({ id }) => !here.has(id));
        setChoices((all) => ({
          ...all,
          [of]: { games: [...already, ...fresh], ended: fresh.length === 0 },
        }));
        setSaid(tn("start.added", fresh.length));
      },
      // No answer: back to the ones that are there, unless they've tapped another since.
      () => setWanted((now) => (now === of ? shown : now)),
    );

  function show(of: Console | "all") {
    setText("");
    setBefore(shown);
    setWanted(of);
    if (!choices[of]) more(of);
  }

  const save = () =>
    send(async () => {
      const state = await savePlayedAction(
        [...played].map(([gameId, status]) => ({ gameId, status })),
      );
      if (!state?.ok) return state;
      // The ones they're still playing aren't asked about yet.
      router.push([...played.values()].some((as) => as !== "playing") ? "/rate" : "/");
    });

  const list = found?.games ?? games;
  return (
    <>
      <BringTicks onBrought={setBrought} />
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
      {consoles.length > 0 ? (
        <div className="mt-4">
          <p aria-hidden="true" className="mb-1.5 text-sm font-semibold">
            {t("start.consolesLabel")}
            {loading ? (
              <span className="ml-2 font-normal text-ink-muted">{t("start.loading")}</span>
            ) : null}
          </p>
          <ScrollRow as="fieldset" label={t("start.consolesLabel")}>
            <ul className="flex w-max gap-2 py-0.5">
              {(["all", ...consoles] as const).map((one) => (
                <li key={one}>
                  <button
                    type="button"
                    aria-pressed={wanted === one}
                    onClick={() => show(one)}
                    className={`min-h-9 rounded-full border px-3.5 py-1 text-sm transition ${
                      wanted === one
                        ? "border-signal bg-signal text-on-signal"
                        : "border-line bg-surface/80 text-ink-muted hover:border-ink-muted hover:text-ink"
                    }`}
                  >
                    {t(`start.consoles.${one}`)}
                  </button>
                </li>
              ))}
            </ul>
          </ScrollRow>
        </div>
      ) : null}
      <p aria-live="polite" className="sr-only">
        {found ? tn("start.found", found.games.length) : said}
      </p>
      {list.length === 0 ? (
        <p className="mt-6 text-ink-muted">
          {found ? t("start.nothing", { text: found.text }) : t("start.nothingLeft")}
        </p>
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
            known={brought.includes(game.id)}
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
            onClick={() => more()}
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
  known,
  onChange,
  eager,
}: {
  game: GameSummary;
  as: PlayedAs | null;
  known: boolean;
  onChange: (as: PlayedAs | null) => void;
  eager: boolean;
}) {
  return (
    <li>
      <PlayedTile
        game={game}
        played={as !== null}
        known={known}
        onChange={(played) => onChange(played ? "finished" : null)}
        eager={eager}
      />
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
