"use client";

import type { GameSummary } from "@memcard/core";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { CardGridSkeleton } from "../ui/skeletons";
import { GameCard } from "./game-card";

interface Page {
  games: GameSummary[];
  nextOffset: number | null;
}

/**
 * Endless browse grid. The first page is rendered on the server; later pages
 * load from /api/v1/games as the end of the list comes into view. A "Load
 * more" button stays as a fallback (and for keyboard users).
 */
export function BrowseGrid({ first, query }: { first: Page; query: Record<string, string> }) {
  const [games, setGames] = useState(first.games);
  const [nextOffset, setNextOffset] = useState(first.nextOffset);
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
      setGames((current) => [...current, ...page.games]);
      setNextOffset(page.nextOffset);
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
      <ul className="stagger grid grid-cols-2 gap-4 min-[420px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
        {games.map((game, i) => (
          // Only the newly added page animates in: the index restarts per page.
          <li key={game.id} style={{ "--i": i % 30 } as CSSProperties}>
            <GameCard game={game} size="fill" morph />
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
          <p className="font-mono text-xs text-ink-muted">
            {t("browse.end", { count: games.length })}
          </p>
        ) : null}
      </div>
    </div>
  );
}
