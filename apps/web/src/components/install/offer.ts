"use client";

import { useSyncExternalStore } from "react";

/** What Chrome, Edge and browsers made from them hand over when they can install the site. */
interface InstallOffer extends Event {
  prompt: () => Promise<unknown>;
}

let offer: InstallOffer | null = null;
let installed = false;
const watchers = new Set<() => void>();
const tell = () => {
  for (const watcher of watchers) watcher();
};

// It comes once, soon after the first page has loaded, so this can't wait for /install to open:
// ServiceWorker, which is on every page, imports it. The browser's own offers stay as they are.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    offer = event as InstallOffer;
    tell();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    installed = true;
    tell();
  });
}

function watch(watcher: () => void) {
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

function look() {
  if (window.matchMedia("(display-mode: standalone)").matches) return "inApp";
  if (installed) return "installed";
  return offer ? "offered" : "unknown";
}

/** Where this browser is with the app. The server can't know, and some browsers never say. */
export const useInstall = () => useSyncExternalStore(watch, look, () => "unknown" as const);

/** Has the browser ask. An offer works once; if it's turned down, the next page brings another. */
export async function install() {
  const taken = offer;
  offer = null;
  await taken?.prompt();
  tell();
}
