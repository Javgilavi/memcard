"use client";

import type { LibraryStatus } from "@memcard/core"; // type-only: erased, so no server code reaches the client
import { useOptimistic, useState, useTransition } from "react";
import { t } from "@/lib/i18n";
import { useToast } from "../ui/toast";

const STATUSES: LibraryStatus[] = [
  "queued",
  "wishlist",
  "playing",
  "paused",
  "finished",
  "dropped",
];

const ACTIVE_STYLE: Record<LibraryStatus, string> = {
  queued: "bg-ink text-paper",
  wishlist: "bg-amber text-[#1b1a17]",
  playing: "bg-teal text-on-signal",
  paused: "bg-amber text-[#1b1a17]",
  finished: "bg-signal text-on-signal",
  dropped: "bg-ink-muted text-paper line-through",
};

/**
 * The viewer's status for a game as one tap. Tapping the current status
 * clears it. Updates instantly and reverts if the server rejects it.
 */
export function StatusPicker({
  current,
  change,
}: {
  current: LibraryStatus | null;
  change: (status: LibraryStatus | null) => Promise<{ ok: boolean; message?: string }>;
}) {
  const toast = useToast();
  const [optimistic, setOptimistic] = useOptimistic(current);
  const [, startTransition] = useTransition();
  // Only the status just picked pops, not the saved one on every page load.
  const [picked, setPicked] = useState<LibraryStatus | null>(null);

  function choose(status: LibraryStatus) {
    const next = optimistic === status ? null : status;
    setPicked(next);
    startTransition(async () => {
      setOptimistic(next);
      const result = await change(next);
      if (!result.ok) toast(result.message ?? t("errors.generic"), "error");
      else toast(next ? t(`status.toast.${next}`) : t("status.toast.cleared"));
    });
  }

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{t("game.status")}</legend>
      <div className="grid grid-cols-3 gap-1">
        {STATUSES.map((status) => {
          const active = optimistic === status;
          return (
            <button
              key={status}
              type="button"
              aria-pressed={active}
              onClick={() => choose(status)}
              className={`${active && picked === status ? "pick-pop " : ""}rounded-sm border px-2 py-1.5 text-xs font-semibold transition motion-safe:active:scale-95 ${
                active
                  ? `border-transparent ${ACTIVE_STYLE[status]}`
                  : "border-line bg-surface text-ink-muted hover:border-ink-muted hover:text-ink"
              }`}
            >
              {t(`status.${status}`)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
