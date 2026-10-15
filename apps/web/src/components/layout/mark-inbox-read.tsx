"use client";

import { useEffect, useRef } from "react";
import { INBOX_READ_EVENT } from "./bell-link";

/** Once the inbox is on screen, marks what it shows as read and clears the bell. */
export function MarkInboxRead({
  upTo,
  action,
}: {
  upTo: string;
  action: (upTo: string) => Promise<void>;
}) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    action(upTo)
      .then(() => window.dispatchEvent(new Event(INBOX_READ_EVENT)))
      .catch(() => {});
  }, [upTo, action]);
  return null;
}
