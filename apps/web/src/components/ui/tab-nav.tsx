"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { showFocused } from "@/lib/show-focused";
import { TAB_TRANSITION } from "./transitions";

export interface TabItem {
  href: string;
  label: string;
  active: boolean;
  /** Shown small after the label. */
  count?: number;
  /** What's above the tabs changes too: the page opens from its top. Others stay where they are. */
  fromTop?: boolean;
}

/**
 * A row of navigation tabs with an underline that slides to the active one.
 * Tabs are links, so they work without JavaScript and keep their URLs.
 */
export function TabNav({
  items,
  label,
  variant = "underline",
  compact = false,
}: {
  items: TabItem[];
  label: string;
  variant?: "underline" | "pill";
  /** Closer together on a phone, for a few long names to fit in it. */
  compact?: boolean;
}) {
  const refs = useRef<(HTMLAnchorElement | null)[]>([]);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);
  const activeIndex = items.findIndex((item) => item.active);

  useLayoutEffect(() => {
    const el = refs.current[activeIndex];
    if (!el) return setIndicator(null);
    const mark = () => {
      const { offsetLeft: left, offsetWidth: width } = el;
      setIndicator((now) => (now?.left === left && now.width === width ? now : { left, width }));
    };
    mark();
    // On a narrow screen the active tab can sit past the edge of the row: bring it into view.
    const row = el.closest("nav");
    if (row && row.scrollWidth > row.clientWidth) {
      const target = el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2;
      row.scrollTo({ left: Math.max(0, target), behavior: "instant" });
    }
    // Tabs grow and shrink in place: a count that changes, the font arriving.
    const sizes = new ResizeObserver(mark);
    for (const tab of refs.current) if (tab) sizes.observe(tab);
    return () => sizes.disconnect();
  }, [activeIndex]);

  const pill = variant === "pill";
  return (
    <nav
      aria-label={label}
      onFocus={showFocused}
      className="relative -mx-1 scroll-px-4 overflow-x-auto [scrollbar-width:none]"
    >
      <div className={`relative flex w-max px-1 ${compact ? "sm:gap-1" : "gap-1"}`}>
        {indicator ? (
          <span
            aria-hidden="true"
            className={`absolute transition-[left,width] duration-300 ease-[var(--ease-out)] ${
              pill ? "inset-y-0 rounded-sm bg-ink" : "bottom-0 h-0.5 bg-signal"
            }`}
            style={{ left: indicator.left, width: indicator.width }}
          />
        ) : null}
        {items.map((item, i) => (
          <Link
            key={item.href}
            href={item.href}
            scroll={item.fromTop ?? false}
            transitionTypes={item.fromTop ? undefined : TAB_TRANSITION}
            ref={(el) => {
              refs.current[i] = el;
            }}
            aria-current={item.active ? "page" : undefined}
            className={`relative z-10 py-1.5 text-sm font-semibold whitespace-nowrap transition-colors ${
              compact ? "px-1.5 sm:px-3" : "px-3"
            } ${item.active ? (pill ? "text-paper" : "text-ink") : "text-ink-muted hover:text-ink"}`}
          >
            {item.label}
            {item.count ? (
              <>
                {" "}
                <span className="ml-1 font-mono text-[10px] font-normal">{item.count}</span>
              </>
            ) : null}
          </Link>
        ))}
      </div>
    </nav>
  );
}
