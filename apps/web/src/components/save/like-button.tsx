"use client";

import { usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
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

// At least 24×24 px to tap (WCAG 2.5.8).
const target =
  "inline-flex min-h-6 min-w-6 items-center justify-center rounded-sm px-1.5 py-1 transition";

/** "1 like", "3 likes": shown as a digit, read out in words. */
function Count({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="font-mono text-xs text-ink-muted">
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">
        {count === 1 ? t("likes.countOne") : t("likes.countOther", { count })}
      </span>
    </span>
  );
}

/**
 * A review's like count, and the button to like it. The count changes at
 * once and goes back if the server says no. Signed-out readers get a link to
 * sign in; a review's author just sees the count. The button's name stays
 * the same ("Like Ana's review") and aria-pressed says whether it's liked.
 */
export function LikeButton({
  authorName,
  count,
  liked,
  toggle,
  signedIn,
}: {
  authorName: string;
  count: number;
  liked: boolean;
  toggle?: (like: boolean) => Promise<{ ok: boolean; message?: string }>;
  signedIn: boolean;
}) {
  const toast = useToast();
  const pathname = usePathname();
  const [state, setState] = useState({ count, liked });
  const [pending, startTransition] = useTransition();

  if (!toggle) {
    if (!signedIn)
      return (
        <span className="inline-flex items-center gap-1">
          <Link
            href={`/sign-in?next=${encodeURIComponent(pathname)}`}
            className={`${target} text-ink-muted hover:text-ink`}
            aria-label={t("likes.signInToLike", { name: authorName })}
          >
            <Heart filled={false} />
          </Link>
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
        aria-label={t("likes.like", { name: authorName })}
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
