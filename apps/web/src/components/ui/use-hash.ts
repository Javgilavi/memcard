import { useSyncExternalStore } from "react";

function onHashChange(look: () => void) {
  window.addEventListener("hashchange", look);
  return () => window.removeEventListener("hashchange", look);
}

/**
 * The part of the page's address after the #, with it. Browsers keep it to themselves: whoever
 * opens the link, the page is the same shared copy. Empty until the page is ready.
 */
export const useHash = () =>
  useSyncExternalStore(
    onHashChange,
    () => window.location.hash,
    () => "",
  );

/** Where the player is, with what's after the #, to come back to. `before`: until it's ready. */
export const useHere = (before: string) =>
  useSyncExternalStore(
    onHashChange,
    () => `${window.location.pathname}${window.location.hash}`,
    () => before,
  );
