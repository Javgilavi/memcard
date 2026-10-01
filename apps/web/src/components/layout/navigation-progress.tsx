"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/** Only slow navigations show the line; fast ones finish before it appears. */
const SHOW_AFTER_MS = 300;

/**
 * A quiet loading line along the header's bottom edge, shown only when the
 * next page takes a moment. Lives inside the header so page transitions
 * never cover it.
 */
export function NavigationProgress() {
  const url = `${usePathname()}?${useSearchParams().toString()}`;
  const [startedFrom, setStartedFrom] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  // Arrived: the URL changed since the click. Compare in render, not an effect.
  const [seenUrl, setSeenUrl] = useState(url);
  if (seenUrl !== url) {
    setSeenUrl(url);
    setStartedFrom(null);
    setVisible(false);
  }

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
      const next = new URL(anchor.href, location.href);
      if (next.origin !== location.origin) return;
      if (next.pathname === location.pathname && next.search === location.search) return;
      setStartedFrom(location.pathname + location.search);
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (startedFrom === null) return;
    const show = setTimeout(() => setVisible(true), SHOW_AFTER_MS);
    // Never leave it running: a failed or cancelled navigation clears it too.
    const giveUp = setTimeout(() => {
      setStartedFrom(null);
      setVisible(false);
    }, 10_000);
    return () => {
      clearTimeout(show);
      clearTimeout(giveUp);
    };
  }, [startedFrom]);

  return (
    <div
      aria-hidden="true"
      className={`nav-loading pointer-events-none absolute inset-x-0 -bottom-px h-0.5 overflow-hidden transition-opacity duration-200 ${
        visible ? "opacity-100" : "opacity-0"
      }`}
    >
      {visible ? (
        <span className="nav-loading-bar block h-full w-1/4 rounded-full bg-signal" />
      ) : null}
    </div>
  );
}
