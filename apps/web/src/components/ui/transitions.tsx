import { type ReactNode, ViewTransition } from "react";

/**
 * Navigation kinds, passed as `transitionTypes` on links and router calls so
 * each <ViewTransition> can pick a fitting animation:
 * - (none)  a normal navigation to another page: the page rises in.
 * - "tab"   switching a tab or filter: a calm opacity fade only.
 *
 * Cover cards morph into their game page (see GameCard). Grids that change in
 * place (browse filters, queue tabs) must NOT be remounted on a change: a
 * remount makes every cover that exists before and after count as "moving",
 * and thirty cards flying at once reads as a glitch. Keep them mounted with
 * stable keys instead; the per-type "none" on `share` does not prevent this.
 */
export const TAB_TRANSITION = ["tab"];

/**
 * Wrap each page's content. Must live in page.tsx, not in a layout — layouts
 * persist, so they never enter or exit.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition
      enter={{ tab: "tab-fade", default: "page" }}
      exit={{ tab: "tab-fade", default: "page" }}
      default="none"
    >
      {children}
    </ViewTransition>
  );
}
