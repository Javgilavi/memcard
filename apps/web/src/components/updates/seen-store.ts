"use client";

import { useSyncExternalStore } from "react";

/**
 * The latest changelog entry this browser has seen, for the "New" dot. Kept in
 * localStorage (per browser, no account data); storage can be blocked or
 * throw, in which case the dot simply never shows.
 */
const KEY = "memcard:changelog-seen";
const EVENT = "memcard:changelog-seen";

function read(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function markChangelogSeen(id: string) {
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    return;
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) onChange();
  };
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Whether `latestId` is newer than what this browser saw. False on the server and before hydration. */
export function useHasUnseen(latestId: string | null) {
  return useSyncExternalStore(
    subscribe,
    () => latestId !== null && read() !== latestId,
    () => false,
  );
}
