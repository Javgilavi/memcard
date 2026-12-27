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
