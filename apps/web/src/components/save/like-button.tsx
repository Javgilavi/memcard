"use client";

import { useState, useTransition } from "react";
import { t, tn } from "@/lib/i18n";
import { SignInLink } from "../ui/sign-in-link";
import { useToast } from "../ui/toast";

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20s-7-4.4-9-9a4.8 4.8 0 0 1 9-3 4.8 4.8 0 0 1 9 3c-2 4.6-9 9-9 9z" />
    </svg>
  );
}

// At least 24×24 px to tap (WCAG 2.5.8). Pulled left by its padding, so the heart lines up with the text above.
const target =
  "-ml-1.5 inline-flex min-h-6 min-w-6 items-center justify-center rounded-sm px-1.5 py-1 transition";

/** "1 like", "3 likes": shown as a digit, read out in words. */
function Count({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="font-mono text-xs text-ink-muted">
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{tn("likes.count", count)}</span>
    </span>
  );
}

/**
 * The like count of a review or shelf, and the button to like it. The count
 * changes at once and goes back if the server says no. Signed-out readers get
 * a link to sign in; whoever it belongs to just sees the count. The button's
 * name stays the same ("Like Ana's review") and aria-pressed says whether it's liked.
 */
export function LikeButton({
  label,
  signInLabel,
  count,
  liked,
  toggle,
  signedIn,
}: {
  label: string;
  signInLabel: string;
  count: number;
  liked: boolean;
  toggle?: (like: boolean) => Promise<{ ok: boolean; message?: string }>;
  signedIn: boolean;
}) {
  const toast = useToast();
  const [state, setState] = useState({ count, liked });
  const [pending, startTransition] = useTransition();

  if (!toggle) {
    if (!signedIn)
      return (
        <span className="inline-flex items-center gap-1">
          <SignInLink
            className={`${target} text-ink-muted hover:text-ink`}
            aria-label={signInLabel}
          >
            <Heart filled={false} />
          </SignInLink>
          <Count count={state.count} />
        </span>
      );
    return state.count > 0 ? (
      <span className="inline-flex items-center gap-1 text-ink-muted">
        <Heart filled />
        <Count count={state.count} />
      </span>
    ) : null;
  }

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        aria-pressed={state.liked}
        aria-label={label}
        onClick={() => {
          // Ignored while saving, rather than disabled, so keyboard focus stays on the button.
          if (pending) return;
          startTransition(async () => {
            const before = state;
            const next = !state.liked;
            setState({ liked: next, count: state.count + (next ? 1 : -1) });
            const result = await toggle(next).catch(() => ({ ok: false, message: undefined }));
            if (!result.ok) {
              setState(before);
              toast(result.message ?? t("errors.generic"), "error");
            }
          });
        }}
        className={`${target} ${state.liked ? "text-signal-text" : "text-ink-muted hover:text-ink"} hover:bg-ink/5`}
      >
        <Heart filled={state.liked} />
      </button>
      <Count count={state.count} />
    </span>
  );
}
