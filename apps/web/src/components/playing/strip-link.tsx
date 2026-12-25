"use client";

import { usePathname } from "next/navigation";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { Clock } from "./clock";
import { LiveDot } from "./live-dot";

export function StripLink({
  title,
  since,
  now,
  forgotten,
}: {
  title: string;
  since: number;
  now: number;
  forgotten: boolean;
}) {
  // That page is the clock itself.
  if (usePathname() === "/playing") return null;
  return (
    <Link
      href="/playing"
      className="playing-strip block border-t border-line bg-teal/10 text-sm font-semibold hover:bg-teal/20"
    >
      <span className="mx-auto flex h-9 max-w-6xl items-center gap-2.5 px-4 2xl:max-w-7xl">
        <LiveDot />
        <span className="min-w-0 truncate">
          {t(forgotten ? "playing.stripForgotten" : "playing.strip", { title })}
        </span>
        {/* Not for screen readers: it would change under them every second. The page has it. */}
        <Clock
          aria-hidden="true"
          since={since}
          now={now}
          className="ml-auto shrink-0 font-mono tabular-nums"
        />
      </span>
    </Link>
  );
}
