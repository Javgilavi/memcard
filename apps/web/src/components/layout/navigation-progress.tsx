"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * A thin bar at the top of the page while a navigation is in flight, so every
 * click gets instant feedback even when the next page takes a moment.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const startedAt = useRef<string | null>(null);

  // Start on any same-site link click that goes somewhere new.
  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey
      )
        return;
      const anchor = (event.target as Element | null)?.closest("a");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      startedAt.current = location.pathname + location.search;
      setState("loading");
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Finish when the URL has changed.
  const _current = `${pathname}?${searchParams.toString()}`;
  useEffect(() => {
    if (startedAt.current === null) return;
    startedAt.current = null;
    setState("done");
    const timer = setTimeout(() => setState("idle"), 350);
    return () => clearTimeout(timer);
  }, []);

  if (state === "idle") return null;
  return (
    <div
      aria-hidden="true"
      className={`nav-progress pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] origin-left bg-signal ${
        state === "loading" ? "nav-progress-run" : "nav-progress-done"
      }`}
    />
  );
}
