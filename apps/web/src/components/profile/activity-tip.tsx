"use client";

import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { formatDate, formatMinutes } from "@/lib/format";
import { t } from "@/lib/i18n";

/** One tooltip for a whole calendar: it follows the day under the pointer (or the finger). */
export function ActivityTip({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<{ text: string; left: number; top: number } | null>(null);

  const calendar = useRef<HTMLDivElement>(null);

  // A finger lifts as soon as it taps, so its tip stays until the next tap elsewhere.
  useEffect(() => {
    if (!tip) return;
    const hide = (event: globalThis.PointerEvent) => {
      if (!calendar.current?.contains(event.target as Node)) setTip(null);
    };
    document.addEventListener("pointerdown", hide);
    return () => document.removeEventListener("pointerdown", hide);
  }, [tip]);

  function show(event: PointerEvent<HTMLDivElement>) {
    const cell = event.target as HTMLElement;
    const { day, minutes, level } = cell.dataset;
    if (!day) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = cell.getBoundingClientRect();
    const played =
      level === "0"
        ? t("activity.none")
        : Number(minutes) > 0
          ? formatMinutes(Number(minutes))
          : t("activity.played");
    const text = `${formatDate(day, "short")} · ${played}`;
    const half = Math.min(text.length * 3.4 + 8, box.width / 2); // 11px mono, and its padding
    setTip({
      text,
      // Kept inside the calendar, so it's never cut off at the edge of a phone.
      left: Math.min(Math.max(at.left - box.left + at.width / 2, half), box.width - half),
      top: at.top - box.top,
    });
  }

  return (
    <div
      ref={calendar}
      className="relative"
      onPointerOver={show}
      onPointerDown={show}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch") setTip(null);
      }}
    >
      {children}
      {tip ? (
        <span
          role="presentation"
          className="activity-tip pointer-events-none absolute z-10 rounded-sm bg-ink px-2 py-1 font-mono text-[11px] whitespace-nowrap text-paper"
          style={{ left: tip.left, top: tip.top }}
        >
          {tip.text}
        </span>
      ) : null}
    </div>
  );
}
