"use client";

import type { GameSummary } from "@memcard/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { t, tn } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { CardGridSkeleton } from "../ui/skeletons";
import { EAGER_IN_GRID, GameCard } from "./game-card";
import { GameToCome, type Wishes } from "./game-to-come";

interface Page {
  games: GameSummary[];
  nextOffset: number | null;
}

/**
 * Endless browse grid. The first page is rendered on the server; later pages
 * load from /api/v1/games as the end of the list comes into view. A "Load
 * more" button stays as a fallback (and for keyboard users).
 */
export function BrowseGrid({
  first,
  query,
  wishes = null,
}: {
  first: Page;
  query: Record<string, string>;
  /** For games to come: what the reader wishes for among them all. */
  wishes?: Wishes;
}) {
  const queryKey = JSON.stringify(query);
  const [shown, setShown] = useState({
    queryKey,
    games: first.games,
    nextOffset: first.nextOffset,
  });
  // A new filter or sort arrives as a new first page. Reset in place instead of
  // remounting the grid: cards that stay keep their element, so nothing flies
  // around (see components/ui/transitions.tsx).
  if (shown.queryKey !== queryKey) {
    setShown({ queryKey, games: first.games, nextOffset: first.nextOffset });
  }
  const { games, nextOffset } = shown;
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const sentinel = useRef<HTMLDivElement>(null);

  const loadMore = useCallback(async () => {
    if (nextOffset === null || status === "loading") return;
    setStatus("loading");
    try {
      const params = new URLSearchParams({ ...query, offset: String(nextOffset) });
      const res = await fetch(`/api/v1/games?${params}`);
      if (!res.ok) throw new Error(String(res.status));
      const page = (await res.json()) as Page;
      setShown((current) => ({
        ...current,
        games: [...current.games, ...page.games],
        nextOffset: page.nextOffset,
      }));
      setStatus("idle");
    } catch {
      setStatus("error");
    }
  }, [nextOffset, query, status]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || nextOffset === null) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadMore();
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore, nextOffset]);

  return (
    <div>
      <ul className="appear grid grid-cols-2 gap-4 min-[420px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
        {games.map((game, i) => (
          <li key={game.id}>
            {query.sort === "upcoming" ? (
              <GameToCome game={game} wishes={wishes} eager={i < EAGER_IN_GRID} />
            ) : (
              <GameCard game={game} size="fill" eager={i < EAGER_IN_GRID} />
            )}
          </li>
        ))}
      </ul>
      {status === "loading" ? (
        <div className="mt-4">
          <CardGridSkeleton />
        </div>
      ) : null}
      <div ref={sentinel} className="mt-8 flex justify-center">
        {nextOffset !== null ? (
          <button
            type="button"
            onClick={loadMore}
            disabled={status === "loading"}
            className={buttonClass("secondary")}
          >
            {status === "loading"
              ? t("browse.loading")
              : status === "error"
                ? t("browse.retry")
                : t("browse.loadMore")}
          </button>
        ) : games.length > 0 ? (
          <p className="font-mono text-xs text-ink-muted">{tn("browse.end", games.length)}</p>
        ) : null}
      </div>
    </div>
  );
}
