"use client";

import { type ReactNode, useState } from "react";
import { t } from "@/lib/i18n";

/** Hides review text behind a tap when the author flagged spoilers. */
export function Spoiler({ hidden, children }: { hidden: boolean; children: ReactNode }) {
  const [revealed, setRevealed] = useState(!hidden);
  if (revealed) return <>{children}</>;
  return (
    <p className="text-sm text-ink-muted">
      {t("save.spoilerHidden")}{" "}
      <button
        type="button"
        onClick={() => setRevealed(true)}
        className="font-semibold text-signal-text underline"
      >
        {t("save.showSpoilers")}
      </button>
    </p>
  );
}
