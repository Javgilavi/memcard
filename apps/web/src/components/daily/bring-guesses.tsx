"use client";

import { useEffect, useRef } from "react";
import { keepVisitorGuessesAction } from "@/app/daily/actions";
import { useToast } from "@/components/ui/toast";
import { useSend } from "@/components/ui/use-send";
import { t } from "@/lib/i18n";
import { allGuesses, forgetGuesses } from "./kept-guesses";

/** Gives a player the puzzles they played in this browser before they signed in. Shows nothing. */
export function BringGuesses() {
  const toast = useToast();
  const [, send] = useSend();
  const looked = useRef(false);

  useEffect(() => {
    if (looked.current) return;
    looked.current = true;
    const kept = allGuesses();
    if (kept.length === 0) return;
    send(async () => {
      // Left where they are if this fails: the next visit tries again.
      const given = await keepVisitorGuessesAction(kept).catch(() => null);
      if (given === null) return;
      forgetGuesses();
      if (given > 0) toast(t("daily.kept"));
    });
  }, [toast, send]);

  return null;
}
