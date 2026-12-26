"use client";

import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { MiniCard } from "../game/game-card";

export interface SearchHit {
  id: string;
  slug: string;
  title: string;
  coverUrl: string | null;
  firstReleasedOn: string | null;
  primaryGenre: string | null;
  goty: boolean;
}

interface SeriesHit {
  slug: string;
  name: string;
  games: number;
}

const isSeries = (option: SearchHit | SeriesHit): option is SeriesHit => "name" in option;

/** The games found and the series called that: after the game of the same name, or else first. */
function listOptions(games: SearchHit[], series?: SeriesHit) {
  if (!series) return games;
  const name = series.name.toLowerCase();
  const at = games.findIndex((game) => game.title.toLowerCase() === name) + 1;
  return [...games.slice(0, at), series, ...games.slice(at)];
}

/**
 * Instant game search. In the header it navigates to the chosen game, or to
 * the series called what was typed; with `onPick` it finds only games, and
 * hands the chosen one to the parent instead (e.g. choosing slots).
 */
export function SearchBox({
  onPick,
  autoFocus = false,
  className = "",
  label = t("nav.search"),
  inputId,
}: {
  onPick?: (game: SearchHit) => void;
  autoFocus?: boolean;
  className?: string;
  /** The input's accessible name, when several search boxes share a page. */
  label?: string;
  inputId?: string;
}) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<(SearchHit | SeriesHit)[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const request = useRef<AbortController | null>(null);
  const withSeries = !onPick;

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      try {
        const search = `q=${encodeURIComponent(q)}&limit=8${withSeries ? "&series=1" : ""}`;
        const res = await fetch(`/api/v1/games/search?${search}`, { signal: controller.signal });
        if (res.ok) {
          const body = (await res.json()) as { games: SearchHit[]; series?: SeriesHit[] };
          setHits(listOptions(body.games, body.series?.[0]));
          setActive(-1);
          setOpen(true);
        }
      } catch {
        // Aborted by a newer keystroke.
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [query, withSeries]);

  function choose(hit: SearchHit | SeriesHit) {
    setOpen(false);
    setQuery("");
    if (isSeries(hit)) router.push(`/series/${hit.slug}`);
    else if (onPick) onPick(hit);
    else router.push(`/games/${hit.slug}`);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(hits.length - 1, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(-1, i - 1));
    } else if (event.key === "Escape") {
      setOpen(false);
    } else if (event.key === "Enter") {
      const hit = hits[active];
      if (hit) {
        event.preventDefault();
        choose(hit);
      } else if (onPick) {
        event.preventDefault();
      }
    }
  }

  const input = (
    <input
      id={inputId}
      type="search"
      name="q"
      value={query}
      onChange={(e) => setQuery(e.target.value)}
      onKeyDown={onKeyDown}
      onFocus={() => hits.length > 0 && setOpen(true)}
      onBlur={() => setTimeout(() => setOpen(false), 150)}
      placeholder={t("search.placeholder")}
      aria-label={label}
      role="combobox"
      aria-expanded={open && hits.length > 0}
      aria-controls={listId}
      aria-autocomplete="list"
      // Only while the options are shown: a closed list has no option to point at.
      aria-activedescendant={
        open && hits.length > 0 && active >= 0 ? `${listId}-${active}` : undefined
      }
      autoComplete="off"
      // biome-ignore lint/a11y/noAutofocus: only right after the user asked to search (a dialog, a "pick another game" button)
      autoFocus={autoFocus}
      className="w-full rounded-sm border border-line bg-surface px-3 py-2 text-sm text-ellipsis text-ink placeholder:text-ink-muted focus:border-ink-muted"
    />
  );

  return (
    <div className={`relative ${className}`}>
      {onPick ? (
        input
      ) : (
        <search>
          <form action="/search">{input}</form>
        </search>
      )}
      {open && hits.length > 0 ? (
        <div className="absolute z-30 mt-1 w-full min-w-72 overflow-hidden rounded-sm border border-line bg-surface shadow-lg">
          <div id={listId} role="listbox" className="max-h-96 overflow-auto py-1">
            {hits.map((hit, i) => (
              <div
                key={isSeries(hit) ? hit.slug : hit.id}
                id={`${listId}-${i}`}
                role="option"
                // Options are reached with the arrow keys via aria-activedescendant, not Tab.
                tabIndex={-1}
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(hit);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-3 px-3 py-1.5 text-sm ${i === active ? "bg-paper" : ""}`}
              >
                {isSeries(hit) ? <SeriesOption series={hit} /> : <GameOption game={hit} />}
              </div>
            ))}
          </div>
          {onPick ? null : (
            // The list shows the first few; the results page has the rest (Enter goes there too).
            <a
              href={`/search?q=${encodeURIComponent(query.trim())}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setOpen(false)}
              className="block truncate border-t border-line px-3 py-2 text-sm font-semibold text-signal-text hover:bg-paper"
            >
              {t("search.seeAll", { query: query.trim() })}
            </a>
          )}
        </div>
      ) : null}
    </div>
  );
}

function GameOption({ game }: { game: SearchHit }) {
  return (
    <>
      <MiniCard game={game} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-semibold">{game.title}</span>
        {game.goty ? (
          <span className="block font-mono text-[11px] text-ink-muted">
            ★ {t("search.gotyHint")}
          </span>
        ) : null}
      </span>
      <span className="font-mono text-xs text-ink-muted">{game.firstReleasedOn?.slice(0, 4)}</span>
    </>
  );
}

const CARD = "notch-sm absolute h-9 w-6 border border-line";

function SeriesOption({ series }: { series: SeriesHit }) {
  return (
    <>
      {/* Where a game has its cover: cards, one behind the other. */}
      <span aria-hidden="true" className="relative h-12 w-9 shrink-0">
        <span className={`${CARD} top-0 right-0 bg-line`} />
        <span className={`${CARD} top-1.5 right-1.5 bg-paper`} />
        <span className={`${CARD} right-3 bottom-0 bg-signal`} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-semibold">{series.name}</span>
        <span className="block font-mono text-[11px] text-ink-muted">
          {t("search.wholeSeries", { count: series.games })}
        </span>
      </span>
    </>
  );
}
