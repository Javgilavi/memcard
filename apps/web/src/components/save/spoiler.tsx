"use client";

import { type ReactNode, useState } from "react";
import { t } from "@/lib/i18n";

/** Hides text behind a tap when its author flagged spoilers. */
export function Spoiler({
  hidden,
  children,
  notice = t("save.spoilerHidden"),
  reveal = t("save.showSpoilers"),
}: {
  hidden: boolean;
  children: ReactNode;
  /** What the cover says and its button, when it isn't a review (a comment, say). */
  notice?: string;
  reveal?: string;
}) {
  const [revealed, setRevealed] = useState(!hidden);
  if (revealed) return <>{children}</>;
  return (
    <p className="text-sm text-ink-muted">
      {notice}{" "}
      <button
        type="button"
        onClick={() => setRevealed(true)}
        className="font-semibold text-signal-text underline"
      >
        {reveal}
      </button>
    </p>
  );
}
