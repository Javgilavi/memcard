"use client";

import { useEffect } from "react";

/** Tells memcard this browser's time zone when a connected account has another one (or none). */
export function TimeZoneSync({
  known,
  remember,
}: {
  known: string | null;
  remember: (timeZone: string) => Promise<void>;
}) {
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // Nothing the player asked for: if it fails, the next visit tries again.
    if (here && here !== known) remember(here).catch(() => {});
  }, [known, remember]);
  return null;
}
