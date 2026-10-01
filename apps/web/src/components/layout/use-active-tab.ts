"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";

export interface TabItem {
  href: string;
  /** Whether this tab is the current page for a pathname. */
  match: (pathname: string) => boolean;
}

/**
 * The active tab, switching the moment a tab is clicked instead of when the
 * next page arrives, so the indicator moves under the finger with no delay.
 */
export function useActiveTab(items: TabItem[]) {
  const pathname = usePathname();
  const [clicked, setClicked] = useState<string | null>(null);
  // Forget the click once the URL has changed (state compare, not an effect).
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setClicked(null);
  }
  const active = clicked ?? items.find((item) => item.match(pathname))?.href ?? null;

  function onNavigate(event: React.MouseEvent, href: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    if (href !== active) setClicked(href);
  }
  return { active, onNavigate };
}
