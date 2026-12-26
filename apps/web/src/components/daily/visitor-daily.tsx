"use client";

import type { DailyState } from "@memcard/core";
import { useCallback, useEffect, useState } from "react";
import { buttonClass } from "@/components/ui/primitives";
import { earlierDaily } from "@/lib/earlier-daily";
import { t } from "@/lib/i18n";
import { DailyGame, type GuessOutcome } from "./daily-game";
import { keepGuesses, keptResults, readGuesses, storedGuesses } from "./kept-guesses";

/** Today's puzzle, or a day's. */
const addressOf = (day?: string) => (day ? `/api/v1/daily/${day}` : "/api/v1/daily");

async function check(address: string, day: string, guesses: string[]) {
  const response = await fetch(address, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ day, guesses }),
  });
  const answer = (await response.json()) as DailyState & { error?: string };
  return response.ok
    ? { puzzle: answer }
    : { puzzle: null, error: answer.error ?? "", over: response.status === 409 };
}

/** The puzzle, where this browser left it. The server says which day it is, not this clock. */
async function load(address: string): Promise<DailyState | "not yet"> {
  const response = await fetch(address);
  if (response.status === 404) return "not yet";
  if (!response.ok) throw new Error("The puzzle didn't load");
  const puzzle = (await response.json()) as DailyState;
  const guesses = readGuesses(puzzle.day);
  if (guesses.length === 0) return puzzle;
  return (await check(address, puzzle.day, guesses)).puzzle ?? puzzle;
}

/**
 * The puzzle for someone without an account: today's or, with `past`, a day's. The page is a copy
 * that all visitors share for days, so the puzzle comes by itself, and their guesses stay in the
 * browser until they sign up.
 */
export function VisitorDaily({ past }: { past?: { day: string; first: string } }) {
  const [puzzle, setPuzzle] = useState<DailyState | "not yet" | null>(null);
  const [failed, setFailed] = useState(false);
  const address = addressOf(past?.day);

  const start = useCallback(() => {
    setFailed(false);
    load(address).then(setPuzzle, () => setFailed(true));
  }, [address]);
  useEffect(start, [start]);

  if (puzzle && puzzle !== "not yet") {
    const { day, guesses } = puzzle;
    const guess = async (value: string): Promise<GuessOutcome> => {
      const after = await check(address, day, [...guesses.map((one) => one.value), value]);
      if (!after.puzzle) return { ok: false, error: after.error, over: after.over };
      keepGuesses(after.puzzle);
      setPuzzle(after.puzzle);
      return { ok: true, solved: after.puzzle.solved, finished: after.puzzle.finished };
    };
    return (
      <DailyGame
        puzzle={puzzle}
        onGuess={guess}
        past={past && { another: earlierDaily(day, past.first, keptResults(storedGuesses())) }}
      />
    );
  }
  return (
    <div className="daily-machine daily-waiting" aria-busy={!failed && !puzzle}>
      <p role="status">
        {puzzle ? t("daily.past.notYet") : failed ? t("daily.loadFailed") : t("daily.loading")}
      </p>
      {failed ? (
        <button type="button" onClick={start} className={buttonClass("secondary")}>
          {t("daily.tryAgain")}
        </button>
      ) : null}
    </div>
  );
}
