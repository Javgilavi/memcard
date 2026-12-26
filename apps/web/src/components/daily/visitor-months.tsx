"use client";

import type { DailyInCalendar } from "@memcard/core";
import { useMemo, useSyncExternalStore } from "react";
import { DailyMonths } from "./daily-months";
import { keptResults, storedGuesses } from "./kept-guesses";

/** Another tab of the browser may be playing. */
function onStorage(look: () => void) {
  window.addEventListener("storage", look);
  return () => window.removeEventListener("storage", look);
}

/** The calendar of someone without an account: how they did is in their browser. */
export function VisitorMonths({ days }: { days: DailyInCalendar[] }) {
  const stored = useSyncExternalStore(onStorage, storedGuesses, () => "");
  const results = useMemo(() => keptResults(stored), [stored]);
  return <DailyMonths days={days} results={results} />;
}
