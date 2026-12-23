"use client";

import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** To the nearest five minutes: a session's hours are worked out, not measured. */
const near = (date: Date) => clock.format(Math.round(date.getTime() / 300_000) * 300_000);

/**
 * "~21:00–22:25" in this browser's time zone, for the player's own synced sessions (nobody else
 * is sent the hours). Drawn after loading, since the server doesn't know the time zone.
 */
export function SessionHours({ from, to }: { from: Date | null; to: Date | null }) {
  const [text, setText] = useState("");
  const [start, end] = [from?.getTime(), to?.getTime()];
  useEffect(() => {
    if (start && end) setText(`~${near(new Date(start))}–${near(new Date(end))}`);
  }, [start, end]);
  if (!text) return null;
  return (
    <span className="font-mono text-xs text-ink-muted" title={t("save.hoursPrivate")}>
      {text}
    </span>
  );
}
