"use client";

import type { DailyState } from "@memcard/core";
import { useCallback, useEffect, useState } from "react";
import { buttonClass } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";
import { DailyGame, type GuessOutcome } from "./daily-game";
import { keepGuesses, readGuesses } from "./kept-guesses";

const ADDRESS = "/api/v1/daily";

async function check(day: string, guesses: string[]) {
  const response = await fetch(ADDRESS, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ day, guesses }),
  });
  const answer = (await response.json()) as DailyState & { error?: string };
  return response.ok
    ? { puzzle: answer }
    : { puzzle: null, error: answer.error ?? "", over: response.status === 409 };
}

/** Today's puzzle, where this browser left it. The server says which day it is, not this clock. */
async function loadToday(date: string | undefined): Promise<DailyState> {
  const response = await fetch(date ? `${ADDRESS}?date=${date}` : ADDRESS);
  if (!response.ok) throw new Error("The daily puzzle didn't load");
  const today = (await response.json()) as DailyState;
  const kept = readGuesses();
  if (kept?.day !== today.day || kept.guesses.length === 0) return today;
  return (await check(today.day, kept.guesses)).puzzle ?? today;
}

/**
 * The puzzle for someone without an account. The page is a copy that all visitors share for days,
 * so the puzzle comes by itself, and their guesses stay in the browser until they sign up.
 */
export function VisitorDaily({ date }: { date?: string }) {
  const [puzzle, setPuzzle] = useState<DailyState | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    loadToday(date).then(setPuzzle, () => setFailed(true));
  }, [date]);
  useEffect(load, [load]);

  async function guess(value: string): Promise<GuessOutcome> {
    if (!puzzle) return { ok: false, error: "", over: false };
    const { day, guesses } = puzzle;
    const after = await check(day, [...guesses.map((one) => one.value), value]);
    if (!after.puzzle) return { ok: false, error: after.error, over: after.over };
    keepGuesses({ day, guesses: after.puzzle.guesses.map((one) => one.value) });
    setPuzzle(after.puzzle);
    return { ok: true, solved: after.puzzle.solved, finished: after.puzzle.finished };
  }

  if (puzzle) return <DailyGame puzzle={puzzle} onGuess={guess} visitor />;
  return (
    <div className="daily-machine daily-waiting" aria-busy={!failed}>
      <p role="status">{failed ? t("daily.loadFailed") : t("daily.loading")}</p>
      {failed ? (
        <button type="button" onClick={load} className={buttonClass("secondary")}>
          {t("daily.tryAgain")}
        </button>
      ) : null}
    </div>
  );
}
