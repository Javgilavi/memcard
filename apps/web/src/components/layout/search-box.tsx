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

/**
 * Instant game search. In the header it navigates to the chosen game; with
 * `onPick` it hands the game to the parent instead (e.g. choosing slots).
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
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const request = useRef<AbortController | null>(null);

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
        const res = await fetch(`/api/v1/games/search?q=${encodeURIComponent(q)}&limit=8`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const body = (await res.json()) as { games: SearchHit[] };
          setHits(body.games);
          setActive(-1);
          setOpen(true);
        }
      } catch {
        // Aborted by a newer keystroke.
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [query]);

  function choose(hit: SearchHit) {
    setOpen(false);
    if (onPick) {
      onPick(hit);
      setQuery("");
    } else {
      router.push(`/games/${hit.slug}`);
      setQuery("");
    }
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
      className="w-full rounded-sm border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-ink-muted"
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
        <div
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-96 w-full min-w-64 overflow-auto rounded-sm border border-line bg-surface py-1 shadow-lg"
        >
          {hits.map((hit, i) => (
            <div
              key={hit.id}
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
              <MiniCard game={hit} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{hit.title}</span>
                {hit.goty ? (
                  <span className="block font-mono text-[11px] text-ink-muted">
                    ★ {t("search.gotyHint")}
                  </span>
                ) : null}
              </span>
              <span className="font-mono text-xs text-ink-muted">
                {hit.firstReleasedOn?.slice(0, 4)}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
