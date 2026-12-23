"use client";

import { useEffect } from "react";

/** Tells memcard this browser's time zone when a connected account has another one (or none). */
export function TimeZoneSync({
  known,
  remember,
}: {
  /** What each connected account has. */
  known: (string | null)[];
  remember: (timeZone: string) => Promise<void>;
}) {
  const zones = known.join(","); // The same text between renders, unlike the array.
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // Nothing the player asked for: if it fails, the next visit tries again.
    if (here && zones.split(",").some((zone) => zone !== here)) remember(here).catch(() => {});
  }, [zones, remember]);
  return null;
}
