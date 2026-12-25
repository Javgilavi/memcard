"use client";

import type { ReactNode } from "react";
import { showFocused } from "@/lib/show-focused";

/**
 * Cards in a row that scrolls sideways, under a title of its own (GameRow brings title and arrows).
 * `relative`, or text that's only for screen readers sticks out of it and makes the page wider.
 */
export function CardScroller({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <ul onFocus={showFocused} className={`relative flex gap-4 overflow-x-auto pb-2 ${className}`}>
      {children}
    </ul>
  );
}
