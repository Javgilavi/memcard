"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { type TabItem, useActiveTab } from "./use-active-tab";

export interface HeaderTab {
  href: string;
  label: string;
  /** Match only this exact path (default: the path and anything below it). */
  exact?: boolean;
  /** Other parts of the site this tab stands for. */
  also?: string[];
}

interface Box {
  x: number;
  width: number;
}

/**
 * The header's page links. Two quiet layers:
 * - an elastic underline under the current tab: when you pick another tab,
 *   its leading edge leaps ahead and the trailing edge catches up, so it
 *   stretches toward the new tab and settles (see .tab-underline in CSS);
 * - a soft pill that follows the pointer between tabs.
 * Both move on click/hover, before the next page arrives.
 */
export function HeaderTabs({ tabs }: { tabs: HeaderTab[] }) {
  const items: TabItem[] = tabs.map((tab) => ({
    href: tab.href,
    match: (p) =>
      [tab.href, ...(tab.also ?? [])].some(
        (part) => p === part || (!tab.exact && p.startsWith(`${part}/`)),
      ),
  }));
  const { active, onNavigate } = useActiveTab(items);
  const listRef = useRef<HTMLDivElement>(null);
  const [boxes, setBoxes] = useState<Record<string, Box>>({});
  const [hovered, setHovered] = useState<string | null>(null);

  // Which way the underline travels, and whether the pill was already showing.
  const lastActiveX = useRef<number | null>(null);
  const [direction, setDirection] = useState<"right" | "left" | "none">("none");
  const pillShown = useRef(false);
  const [pillGlides, setPillGlides] = useState(false);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const next: Record<string, Box> = {};
      for (const link of list.querySelectorAll<HTMLElement>("[data-tab]")) {
        next[link.dataset.tab as string] = { x: link.offsetLeft, width: link.offsetWidth };
      }
      setBoxes(next);
    };
    measure();
    // Widths change when web fonts finish loading.
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  const activeBox = active ? boxes[active] : undefined;
  useLayoutEffect(() => {
    if (!activeBox) {
      lastActiveX.current = null;
      setDirection("none");
      return;
    }
    const from = lastActiveX.current;
    setDirection(
      from === null || from === activeBox.x ? "none" : from < activeBox.x ? "right" : "left",
    );
    lastActiveX.current = activeBox.x;
  }, [activeBox]);

  const hoverBox = hovered ? boxes[hovered] : undefined;
  useLayoutEffect(() => {
    // The pill fades in where the pointer is, and only slides between tabs.
    setPillGlides(pillShown.current && hoverBox !== undefined);
    pillShown.current = hoverBox !== undefined;
  }, [hoverBox]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: pointer-only highlight; links stay the controls
    <div
      ref={listRef}
      className="relative flex items-center gap-1"
      onMouseLeave={() => setHovered(null)}
    >
      <span
        aria-hidden="true"
        className={`tab-hover pointer-events-none absolute inset-y-0 left-0 rounded-full bg-ink/[0.06] ${
          pillGlides ? "tab-hover-glide" : ""
        }`}
        style={{
          width: hoverBox?.width ?? 0,
          transform: `translateX(${hoverBox?.x ?? 0}px)`,
          opacity: hoverBox ? 1 : 0,
        }}
      />
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          data-tab={tab.href}
          aria-current={tab.href === active ? "page" : undefined}
          onClick={(event) => onNavigate(event, tab.href)}
          onMouseEnter={() => setHovered(tab.href)}
          onFocus={() => setHovered(tab.href)}
          onBlur={() => setHovered(null)}
          className={`relative rounded-full px-2.5 py-1.5 transition-colors duration-200 ${
            tab.href === active ? "text-ink" : "text-ink-muted hover:text-ink"
          }`}
        >
          {tab.label}
        </Link>
      ))}
      <span
        aria-hidden="true"
        className={`tab-underline pointer-events-none absolute -bottom-1 h-0.5 rounded-full bg-signal tab-underline-${direction}`}
        style={
          {
            "--tab-l": `${(activeBox?.x ?? 0) + 10}px`,
            "--tab-r": `${(activeBox ? activeBox.x + activeBox.width : 0) - 10}px`,
            opacity: activeBox ? 1 : 0,
          } as React.CSSProperties
        }
      />
    </div>
  );
}
