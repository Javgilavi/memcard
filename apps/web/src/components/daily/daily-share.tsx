"use client";

import type { DailyTry } from "@memcard/core";
import { useState } from "react";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { challengePath } from "./challenge";

type Mark = "correct" | "present" | "absent";
const SQUARES: Record<Mark, string> = { correct: "🟩", present: "🟨", absent: "⬛" };
const TRIES: Record<DailyTry, string> = { hit: "🟩", close: "🟨", miss: "🟥" };

interface Result {
  day: string;
  mode: string;
  solved: boolean;
  guesses: { marks: Mark[] | null; how: DailyTry }[];
  /** Days in a row, today included. */
  streak?: number;
  /** The player's handle, which signs their challenges. None without an account. */
  me?: string;
  /** Not today's puzzle. */
  past: boolean;
}

/**
 * The result as text to paste in a chat, like Wordle's: one row of squares per try for the word
 * puzzle (no letters, so nothing is given away), or a square per try for the others. It doesn't
 * say whose it is; whoever opens the link is told how many tries there are to beat.
 */
function resultText({ day, mode, solved, guesses, streak = 0, past }: Result, origin: string) {
  const score = solved ? String(guesses.length) : "X";
  const grid = guesses.some((guess) => guess.marks)
    ? guesses.map((guess) => (guess.marks ?? []).map((mark) => SQUARES[mark]).join("")).join("\n")
    : guesses.map(({ how }) => TRIES[how]).join("");
  return [
    t("daily.shareHeading", { day }),
    t("daily.shareScore", { mode, score }),
    "",
    grid,
    ...(streak > 1 ? [`🔥 ${t("daily.streak", { count: streak })}`] : []),
    "",
    origin + challengePath(day, solved ? guesses.length : "x", past),
  ].join("\n");
}

/** A line and a link for a friend, who sees who sent it. */
function challengeText({ day, solved, guesses, me, past }: Result, origin: string) {
  const tries = guesses.length;
  const puzzle = past
    ? t("daily.challenge.thatDays", { date: formatDate(day) })
    : t("daily.challenge.todays");
  return [
    solved
      ? tn("daily.challenge.text", tries, { puzzle })
      : t("daily.challenge.textFailed", { puzzle }),
    origin + challengePath(day, solved ? tries : "x", past, me),
  ].join("\n");
}

/** Shares the result through the phone's share sheet, or copies it where there's none. */
export function DailyShare(result: Result) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  async function share(write: (result: Result, origin: string) => string) {
    const text = write(result, window.location.origin);
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (error) {
        // Closing the share sheet isn't a failure; anything else falls back to copying.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast(t("share.failed"), "error");
    }
  }

  return (
    <div className="daily-share">
      <button type="button" className="daily-share-button" onClick={() => share(resultText)}>
        <span aria-hidden="true">↗</span> {t("daily.share")}
      </button>
      <button
        type="button"
        className="daily-share-button is-dare"
        onClick={() => share(challengeText)}
      >
        {t("daily.challenge.button")}
      </button>
      <span role="status" className="daily-share-status">
        {copied ? t("daily.copied") : ""}
      </span>
    </div>
  );
}
