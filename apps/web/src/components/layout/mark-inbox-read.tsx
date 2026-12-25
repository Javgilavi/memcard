"use client";

import { useEffect, useRef } from "react";
import { INBOX_READ_EVENT } from "./bell-link";

/** The ids of what's shown, by where each is kept (core's inboxIds). */
type Shown = { own?: string[]; community?: string[]; notices?: string[]; answers?: string[] };

/** The phone's own list doesn't keep what the player has just seen here. */
async function closeNotifications() {
  const registration = await navigator.serviceWorker?.getRegistration();
  for (const shown of (await registration?.getNotifications()) ?? []) shown.close();
}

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
      .then(() => {
        window.dispatchEvent(new Event(INBOX_READ_EVENT));
        return closeNotifications();
      })
      .catch(() => {});
  }, [shown, action]);
  return null;
}
