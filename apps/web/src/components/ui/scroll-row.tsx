"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { showFocused } from "@/lib/show-focused";

/**
 * A horizontal row that scrolls, with ‹ › buttons that appear only when
 * there is more to see on that side. Touch and trackpads scroll it directly;
 * the buttons are for mouse users. The current item (aria-current, or the
 * button that's pressed) is scrolled into view on load. `as` a group when
 * what's in it doesn't lead to other pages.
 */
export function ScrollRow({
  label,
  as: Row = "nav",
  children,
}: {
  label: string;
  as?: "nav" | "fieldset";
  children: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const update = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    setEdges({
      start: el.scrollLeft <= 1,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
    });
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const current = el.querySelector<HTMLElement>('[aria-current="page"], [aria-pressed="true"]');
    if (current && current.offsetLeft + current.offsetWidth > el.clientWidth) {
      el.scrollLeft = current.offsetLeft - el.clientWidth / 3;
    }
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [update]);

  function page(direction: 1 | -1) {
    const el = scroller.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: direction * el.clientWidth * 0.75, behavior: reduce ? "auto" : "smooth" });
  }

  const fade = `${edges.start ? "" : "scroll-fade-start"} ${edges.end ? "" : "scroll-fade-end"}`;
  return (
    <Row aria-label={label} onFocus={showFocused} className="relative min-w-0">
      <div
        ref={scroller}
        onScroll={update}
        className={`scroll-px-12 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${fade}`}
      >
        {children}
      </div>
      <ArrowButton side="start" hidden={edges.start} onClick={() => page(-1)} />
      <ArrowButton side="end" hidden={edges.end} onClick={() => page(1)} />
    </Row>
  );
}

function ArrowButton({
  side,
  hidden,
  onClick,
}: {
  side: "start" | "end";
  hidden: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      // Out of the tab order: keyboard users already move through the links themselves.
      tabIndex={-1}
      aria-label={side === "start" ? t("common.scrollLeft") : t("common.scrollRight")}
      className={`absolute top-1/2 z-10 grid size-8 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface text-ink shadow-sm transition-opacity duration-200 hover:border-ink-muted ${
        side === "start" ? "-left-1" : "-right-1"
      } ${hidden ? "pointer-events-none opacity-0" : "opacity-100"}`}
    >
      <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
        <path
          d={side === "start" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
