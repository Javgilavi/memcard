"use client";

import { useEffect, useState } from "react";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { takeNewBadges } from "@/lib/new-badges";
import { useToast } from "../ui/toast";

/** Fired by the inbox once it has marked notifications read, so the bell clears without a reload. */
export const INBOX_READ_EVENT = "memcard:inbox-read";

/** The bell link: its badge and its label follow the unread count, and what waits for a moderator. */
export function BellLink({
  unread,
  waiting,
  countedAt,
}: {
  unread: number;
  waiting: number;
  /** One was read and another came: it's 1 again, but a newer 1. */
  countedAt: number;
}) {
  const [left, setLeft] = useState(unread);
  const toast = useToast();
  const count = left + waiting;
  const badge = count > 9 ? "9+" : String(count);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new count, though it may be the same
  useEffect(() => setLeft(unread), [unread, countedAt]);
  // Whatever earned a badge counted again (lib/badges.ts).
  // biome-ignore lint/correctness/useExhaustiveDependencies: with each count
  useEffect(() => {
    const news = takeNewBadges();
    if (news) toast(news);
  }, [countedAt, toast]);
  useEffect(() => {
    const clear = () => setLeft(0);
    // A notification came in while the page was open (public/sw.js).
    const hear = ({ data }: MessageEvent) => {
      if (typeof data?.unread === "number") setLeft(data.unread);
    };
    const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined;
    window.addEventListener(INBOX_READ_EVENT, clear);
    worker?.addEventListener("message", hear);
    return () => {
      window.removeEventListener(INBOX_READ_EVENT, clear);
      worker?.removeEventListener("message", hear);
    };
  }, []);
  // The same number on the app's icon, where memcard is installed, until they sign out.
  useEffect(() => {
    if (!("setAppBadge" in navigator)) return;
    navigator.setAppBadge(left).catch(() => {});
    return () => void navigator.clearAppBadge().catch(() => {});
  }, [left]);
  return (
    <Link
      href="/notifications"
      aria-label={
        count > 0
          ? t(waiting > 0 ? "inbox.bellWaiting" : "inbox.bellUnread", { count: badge })
          : t("inbox.title")
      }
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
          {badge}
        </span>
      ) : null}
    </Link>
  );
}
