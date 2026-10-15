"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useTransition } from "react";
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

const base =
  "inline-flex items-center gap-1.5 rounded-sm px-1.5 py-0.5 font-mono text-xs transition";

/**
 * A review's like count, and the button to like it. The count changes at
 * once and goes back if the server says no. Signed-out readers get a link to
 * sign in; a review's author just sees the count.
 */
export function LikeButton({
  count,
  liked,
  toggle,
  signedIn,
}: {
  count: number;
  liked: boolean;
  toggle?: (like: boolean) => Promise<{ ok: boolean }>;
  signedIn: boolean;
}) {
  const toast = useToast();
  const pathname = usePathname();
  const [state, setState] = useState({ count, liked });
  const [pending, startTransition] = useTransition();
  const countLabel = state.count > 0 ? <span>{state.count}</span> : null;

  if (!toggle) {
    if (!signedIn)
      return (
        <Link
          href={`/sign-in?next=${encodeURIComponent(pathname)}`}
          className={`${base} text-ink-muted hover:text-ink`}
          aria-label={t("likes.signInToLike", { count: state.count })}
        >
          <Heart filled={false} />
          {countLabel}
        </Link>
      );
    return state.count > 0 ? (
      <span className={`${base} text-ink-muted`}>
        <Heart filled />
        <span aria-hidden="true">{state.count}</span>
        <span className="sr-only">{t("likes.count", { count: state.count })}</span>
      </span>
    ) : null;
  }

  return (
    <button
      type="button"
      aria-pressed={state.liked}
      aria-label={t("likes.like", { count: state.count })}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const before = state;
          const next = !state.liked;
          setState({ liked: next, count: state.count + (next ? 1 : -1) });
          const result = await toggle(next).catch(() => ({ ok: false }));
          if (!result.ok) {
            setState(before);
            toast(t("errors.generic"), "error");
          }
        })
      }
      className={`${base} ${state.liked ? "text-signal-text" : "text-ink-muted hover:text-ink"} hover:bg-ink/5`}
    >
      <Heart filled={state.liked} />
      {countLabel}
    </button>
  );
}
