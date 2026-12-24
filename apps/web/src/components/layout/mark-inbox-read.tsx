"use client";

import { useEffect, useRef } from "react";
import { INBOX_READ_EVENT } from "./bell-link";

/** The ids of what's shown, by where each is kept (core's inboxIds). */
type Shown = { own?: string[]; community?: string[]; notices?: string[]; answers?: string[] };

/** Once the inbox is on screen, marks what it shows as read and clears the bell. */
export function MarkInboxRead({
  shown,
  action,
}: {
  shown: Shown;
  action: (shown: Shown) => Promise<void>;
}) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    action(shown)
      .then(() => window.dispatchEvent(new Event(INBOX_READ_EVENT)))
      .catch(() => {});
  }, [shown, action]);
  return null;
}
