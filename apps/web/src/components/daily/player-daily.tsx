"use client";

import type { DailyState } from "@memcard/core";
import { useEffect, useRef, useTransition } from "react";
import { keepVisitorGuessesAction, submitDailyGuessAction } from "@/app/daily/actions";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { DailyGame } from "./daily-game";
import { forgetGuesses, readGuesses } from "./kept-guesses";

/** The puzzle of someone signed in: each guess is saved, and the ones from before come along. */
export function PlayerDaily({
  puzzle,
  streak,
  me,
}: {
  puzzle: DailyState;
  streak: number;
  me: string;
}) {
  const toast = useToast();
  const [, startTransition] = useTransition();
  const looked = useRef(false);
  const { day } = puzzle;
  const started = puzzle.guesses.length > 0;

  useEffect(() => {
    if (looked.current) return;
    looked.current = true;
    const kept = readGuesses();
    if (!kept) return;
    if (started || kept.day !== day) return forgetGuesses();
    startTransition(async () => {
      // Left where they are if this fails: the next visit tries again.
      const moved = await keepVisitorGuessesAction(day, kept.guesses).catch(() => null);
      if (moved === null) return;
      forgetGuesses();
      if (moved) toast(t("daily.kept"));
    });
  }, [day, started, toast]);

  return (
    <DailyGame
      puzzle={puzzle}
      streak={streak}
      me={me}
      onGuess={(guess) => submitDailyGuessAction(day, guess)}
    />
  );
}
