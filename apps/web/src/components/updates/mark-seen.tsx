"use client";

import { useEffect } from "react";
import { markChangelogSeen } from "./seen-store";

/** On the changelog page: remembers the newest entry so the "New" dot goes away. */
export function MarkChangelogSeen({ latestId }: { latestId: string | null }) {
  useEffect(() => {
    if (latestId) markChangelogSeen(latestId);
  }, [latestId]);
  return null;
}
