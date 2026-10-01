"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { type TabItem, useActiveTab } from "./use-active-tab";

export interface HeaderTab {
  href: string;
  label: string;
  /** Match only this exact path (default: the path and anything below it). */
  exact?: boolean;
}

/**
 * The header's page links with one indicator that glides from the old tab to
 * the new one as soon as a tab is clicked. Nothing else moves.
 */
export function HeaderTabs({ tabs }: { tabs: HeaderTab[] }) {
  const items: TabItem[] = tabs.map((tab) => ({
    href: tab.href,
    match: (p) => (tab.exact ? p === tab.href : p === tab.href || p.startsWith(`${tab.href}/`)),
  }));
  const { active, onNavigate } = useActiveTab(items);
  const listRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ x: number; width: number } | null>(null);
  // Glide only between tabs: the first placement (and coming back from no
  // active tab) appears in place instead of sliding in from the left.
  const [glide, setGlide] = useState(false);
  const placed = useRef(false);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const link = active
        ? list.querySelector<HTMLElement>(`[data-tab="${CSS.escape(active)}"]`)
        : null;
      setGlide(placed.current && link !== null);
      placed.current = link !== null;
      setBox(link ? { x: link.offsetLeft, width: link.offsetWidth } : null);
    };
    measure();
    // Widths change when web fonts finish loading.
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [active]);

  return (
    <div ref={listRef} className="relative flex items-center gap-5">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          data-tab={tab.href}
          aria-current={tab.href === active ? "page" : undefined}
          onClick={(event) => onNavigate(event, tab.href)}
          className={`py-1 transition-colors duration-200 ${
            tab.href === active ? "text-ink" : "text-ink-muted hover:text-ink"
          }`}
        >
          {tab.label}
        </Link>
      ))}
      <span
        aria-hidden="true"
        className={`tab-indicator pointer-events-none absolute -bottom-0.5 left-0 h-0.5 rounded-full bg-signal ${
          glide ? "tab-indicator-glide" : ""
        }`}
        style={{
          width: box?.width ?? 0,
          transform: `translateX(${box?.x ?? 0}px)`,
          opacity: box ? 1 : 0,
        }}
      />
    </div>
  );
}
