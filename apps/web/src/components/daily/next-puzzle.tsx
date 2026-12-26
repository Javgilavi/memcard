"use client";

import { useEffect, useState } from "react";
import { formatMinutes } from "@/lib/format";
import { t } from "@/lib/i18n";

/** Opens the page anew: there's another puzzle since this one was opened. */
export function NewPuzzleButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.assign("/daily")}
      className="font-semibold text-signal-text underline"
    >
      {t("daily.playNew")}
    </button>
  );
}

/** How long until the next puzzle, or the way to it once it's there. */
export function NextPuzzle({ day }: { day: string }) {
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(() => {
    const next = Date.parse(`${day}T00:00:00Z`) + 86_400_000;
    const look = () => setMinutes(Math.max(0, Math.ceil((next - Date.now()) / 60_000)));
    look();
    const timer = setInterval(look, 15_000);
    return () => clearInterval(timer);
  }, [day]);

  // The server doesn't write a time that would be wrong by the time it's read.
  if (minutes === null) return t("daily.comeBack");
  if (minutes === 0) return <NewPuzzleButton />;
  return t("daily.nextIn", { time: formatMinutes(minutes) });
}
