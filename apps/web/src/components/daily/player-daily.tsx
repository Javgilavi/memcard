"use client";

import type { DailyState } from "@memcard/core";
import { submitDailyGuessAction } from "@/app/daily/actions";
import { DailyGame, type PastPuzzle } from "./daily-game";

/** The puzzle of someone signed in: each guess is saved in their account. */
export function PlayerDaily({
  puzzle,
  streak,
  me,
  past,
}: {
  puzzle: DailyState;
  streak?: number;
  me: string;
  past?: PastPuzzle;
}) {
  return (
    <DailyGame
      puzzle={puzzle}
      streak={streak}
      me={me}
      past={past}
      onGuess={(guess) => submitDailyGuessAction(puzzle.day, guess, past !== undefined)}
    />
  );
}
