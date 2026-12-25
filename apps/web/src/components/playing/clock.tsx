"use client";

import { type ComponentProps, useEffect, useState } from "react";

/** "1:23:07": hours, minutes, seconds. */
function clockText(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}

/**
 * The time since a moment, second by second. `now` is when the server drew it, so that the first
 * picture in the browser is the same one.
 */
export function Clock({
  since,
  now,
  ...props
}: { since: number; now: number } & ComponentProps<"span">) {
  const [at, setAt] = useState(now);
  useEffect(() => {
    const tick = () => setAt(Date.now());
    tick();
    const ticking = setInterval(tick, 1000);
    return () => clearInterval(ticking);
  }, []);
  return <span {...props}>{clockText(at - since)}</span>;
}
