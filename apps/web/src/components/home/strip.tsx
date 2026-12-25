"use client";

import { type ReactNode, useState, useSyncExternalStore } from "react";
import { hideStripAction } from "@/app/home/actions";
import { HOME_STRIPS, type HomeStrip } from "@/lib/home-strips";

const never = () => () => {};

/**
 * A line at the top of Home that can be closed: today's puzzle, the year's goal, Wrapped. The page
 * leaves it out after that (app/page.tsx). The browser remembers the closing by itself, so there's
 * no request to wait for, or to lose by reloading. It's still a form, for a click before the
 * page's script has loaded. Without `closing`, it stays. A `tall` one has more than a line.
 */
export function Strip({
  label,
  closing,
  tall = false,
  className = "",
  children,
}: {
  label: string;
  /** What is closed (lib/home-strips.ts) and what its button says. */
  closing?: { strip: HomeStrip; value: string; label: string };
  tall?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [closed, setClosed] = useState(false);
  const cookie = closing ? `${HOME_STRIPS[closing.strip].cookie}=${closing.value}` : null;
  // Going back to Home shows the page as it was, from before this was closed.
  const closedEarlier = useSyncExternalStore(
    never,
    () => cookie !== null && document.cookie.split("; ").includes(cookie),
    () => false,
  );
  if (closed || closedEarlier) return null;

  return (
    <section
      aria-label={label}
      className={`notch relative border border-line bg-surface ${tall ? "p-4" : `flex items-center gap-3 py-3 pl-3 sm:gap-4 sm:pl-4 ${closing ? "pr-11" : "pr-4"}`} ${className}`}
    >
      {children}
      {closing ? (
        <form
          action={hideStripAction.bind(null, closing.strip, closing.value)}
          onSubmit={(event) => {
            event.preventDefault();
            // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing in Safari before 18.4
            document.cookie = `${cookie}; Path=/; Max-Age=${HOME_STRIPS[closing.strip].seconds}; SameSite=Lax`;
            setClosed(true);
          }}
          className={`absolute right-1.5 ${tall ? "top-1.5" : "top-1/2 -translate-y-1/2"}`}
        >
          <button
            type="submit"
            aria-label={closing.label}
            className="grid size-9 place-items-center text-ink-muted hover:text-ink"
          >
            <svg
              viewBox="0 0 16 16"
              className="size-4"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
            </svg>
          </button>
        </form>
      ) : null}
    </section>
  );
}

/** What a strip says: a line in bold and another below it. */
export function StripText({ title, body }: { title: string; body: string }) {
  return (
    <p className="min-w-0 flex-1 text-sm leading-snug">
      <span className="block font-bold">{title}</span>
      <span className="block text-ink-muted">{body}</span>
    </p>
  );
}
