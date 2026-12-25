"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect } from "react";

/** Where each part is since Settings became four pages; it was one, with an anchor for each. */
const MOVED: Record<string, string> = {
  connections: "connections",
  import: "connections",
  assistants: "connections",
  notifications: "notifications",
  sales: "notifications",
  email: "notifications",
  "change-email": "account",
  blocked: "account",
  data: "account",
};

/** Sends on whoever comes from an old link, in an email or a bookmark: only the browser sees anchors. */
export function OldSettingsAddress() {
  const router = useRouter();
  useLayoutEffect(() => {
    const sendOn = () => {
      const page = MOVED[window.location.hash.slice(1)];
      if (page) router.replace(`/settings/${page}${window.location.hash}`);
    };
    sendOn();
    // Opened with Settings already on screen, only the anchor changes.
    window.addEventListener("hashchange", sendOn);
    return () => window.removeEventListener("hashchange", sendOn);
  }, [router]);
  return null;
}
