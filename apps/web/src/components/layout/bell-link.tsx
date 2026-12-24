"use client";

import { useEffect, useState } from "react";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";

/** Fired by the inbox once it has marked notifications read, so the bell clears without a reload. */
export const INBOX_READ_EVENT = "memcard:inbox-read";

/** The bell link: its badge and its label follow the unread count. */
export function BellLink({ unread }: { unread: number }) {
  const [count, setCount] = useState(unread);
  useEffect(() => setCount(unread), [unread]);
  useEffect(() => {
    const clear = () => setCount(0);
    window.addEventListener(INBOX_READ_EVENT, clear);
    return () => window.removeEventListener(INBOX_READ_EVENT, clear);
  }, []);
  return (
    <Link
      href="/notifications"
      aria-label={count > 0 ? t("inbox.bellUnread", { count }) : t("inbox.title")}
      className="relative grid size-9 shrink-0 place-items-center rounded-sm text-ink-muted transition hover:bg-ink/5 hover:text-ink"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
        <path d="M10 20.5a2 2 0 0 0 4 0" />
      </svg>
      {count > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -top-0.5 -right-0.5 min-w-[1.1rem] rounded-full bg-signal px-1 text-center font-mono text-[10px] leading-[1.1rem] font-bold text-on-signal"
        >
          {count > 9 ? "9+" : count}
        </span>
      ) : null}
    </Link>
  );
}
