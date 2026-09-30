import { type ReactNode, ViewTransition } from "react";

/**
 * Wrap each page's content: on navigation the old page fades out quickly and
 * the new one rises in (the `.page` animations in globals.css). Must live in
 * page.tsx, not in a layout — layouts persist, so they never enter or exit.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="page" exit="page" default="none">
      {children}
    </ViewTransition>
  );
}

/**
 * Crossfades content that changes within the same page, such as the list
 * under a set of tabs. Pass the current tab (or filter) as `contentKey`.
 */
export function TabContent({ contentKey, children }: { contentKey: string; children: ReactNode }) {
  return (
    <ViewTransition
      key={contentKey}
      name="tab-content"
      share="tab-content"
      enter="tab-content"
      default="none"
    >
      <div>{children}</div>
    </ViewTransition>
  );
}
