"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { showFocused } from "@/lib/show-focused";

/**
 * A titled, horizontally scrolling row of cards. Swipe on touch screens;
 * arrow buttons on larger screens appear only when there is more to see.
 */
export function GameRow({
  title,
  href,
  children,
}: {
  title: string;
  /** Optional "See all" destination. */
  href?: string;
  children: ReactNode;
}) {
  const track = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    setEdges({
      start: el.scrollLeft <= 4,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const scroll = (direction: 1 | -1) => {
    const el = track.current;
    el?.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: "smooth" });
  };

  const arrow =
    "hidden size-8 items-center justify-center rounded-full border border-line bg-surface text-ink transition hover:border-ink-muted motion-safe:active:scale-90 disabled:opacity-30 sm:inline-flex";

  return (
    <section aria-label={title}>
      <div className="mb-3 flex items-center justify-between gap-4 border-b border-line pb-2">
        <h2 className="text-xl font-bold">{title}</h2>
        <div className="flex items-center gap-2">
          {href ? (
            <Link
              href={href}
              className="text-sm font-semibold text-signal-text hover:underline sm:mr-2"
            >
              {t("home.seeAll")} →
            </Link>
          ) : null}
          <button
            type="button"
            className={arrow}
            onClick={() => scroll(-1)}
            disabled={edges.start}
            aria-label={t("home.scrollBack")}
          >
            ‹
          </button>
          <button
            type="button"
            className={arrow}
            onClick={() => scroll(1)}
            disabled={edges.end}
            aria-label={t("home.scrollForward")}
          >
            ›
          </button>
        </div>
      </div>
      <ul
        ref={track}
        onScroll={measure}
        onFocus={showFocused}
        className="appear -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pt-2 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </ul>
    </section>
  );
}
