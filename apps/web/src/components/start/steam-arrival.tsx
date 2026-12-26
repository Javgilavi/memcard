"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { t, tn } from "@/lib/i18n";
import Link from "../ui/link";
import { buttonClass } from "../ui/primitives";

/** Looked for every few seconds, and for no longer than anybody waits on a page. */
const EVERY_MS = 4000;
const LOOKS = 20;

/** The games of someone who has just connected Steam: on their way, here, or kept private there. */
export function SteamArrival({
  state,
  problem,
  toRate,
}: {
  state: "reading" | "ok" | "private" | "error";
  /** What went wrong, in words for the player. */
  problem: string | null;
  toRate: number;
}) {
  const router = useRouter();
  const [looks, setLooks] = useState(0);
  const waiting = state === "reading" && looks < LOOKS;
  useEffect(() => {
    if (!waiting) return;
    const next = setTimeout(() => {
      setLooks(looks + 1);
      router.refresh();
    }, EVERY_MS);
    return () => clearTimeout(next);
  }, [waiting, looks, router]);

  return (
    <div className="notch mt-4 flex max-w-2xl flex-wrap items-center justify-between gap-3 border border-line bg-surface p-4">
      <p role="status" className="min-w-0 flex-1 basis-60 text-sm">
        <strong className="block font-display text-base">
          {state === "ok"
            ? toRate > 0
              ? tn("start.steamHere", toRate)
              : t("start.steamNothing")
            : t(`start.steamState.${state}`)}
        </strong>
        <span className="text-ink-muted">
          {state === "ok"
            ? t("start.steamHereHint")
            : state === "reading" && !waiting
              ? t("start.steamSlow")
              : state === "error" && problem
                ? problem
                : t(`start.steamHint.${state}`)}
        </span>
      </p>
      {state === "ok" && toRate > 0 ? (
        <Link href="/rate" className={buttonClass("primary", "px-3 py-1.5")}>
          {t("start.steamRate")}
        </Link>
      ) : state === "private" || state === "error" ? (
        <Link href="/settings/connections" className={buttonClass("secondary", "px-3 py-1.5")}>
          {t("start.steamFix")}
        </Link>
      ) : null}
    </div>
  );
}
