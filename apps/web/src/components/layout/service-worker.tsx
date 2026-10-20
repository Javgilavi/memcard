"use client";

import { useEffect } from "react";

/**
 * Registers public/sw.js, which shows an offline page instead of the browser's
 * error when there's no connection, and makes the site installable on
 * Android. Production only: in development it would get in the way of reloads.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Not supported here (private mode, some embedded browsers): the site works without it.
    });
  }, []);
  return null;
}
