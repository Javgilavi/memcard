import type { FocusEvent } from "react";

/**
 * For rows that scroll sideways: what the keyboard moves to shows whole. Browsers leave an item
 * where it is once a part of it can be seen, even if the rest is past the edge or under an arrow.
 * Clicks move nothing: the thing being clicked would slip away from under the pointer.
 */
export function showFocused({ target }: FocusEvent<HTMLElement>) {
  if (target.matches(":focus-visible"))
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
}
