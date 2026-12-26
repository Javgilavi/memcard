"use client";

import type { DailyTry } from "@memcard/core";
import { useState } from "react";
import { t } from "@/lib/i18n";

type Mark = "correct" | "present" | "absent";
const SQUARES: Record<Mark, string> = { correct: "🟩", present: "🟨", absent: "⬛" };
const TRIES: Record<DailyTry, string> = { hit: "🟩", close: "🟨", miss: "🟥" };

/**
 * The result as text to paste in a chat, like Wordle's: one row of squares per try for the word
 * puzzle (no letters, so nothing is given away), or a square per try for the others.
 */
export function shareText({
  day,
  mode,
  solved,
  guesses,
  streak = 0,
  origin,
}: {
  day: string;
  mode: string;
  solved: boolean;
  guesses: { marks: Mark[] | null; how: DailyTry }[];
  /** Days in a row, today included. */
  streak?: number;
  origin: string;
}) {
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
    `${origin}/daily`,
  ].join("\n");
}

/** Shares the result through the phone's share sheet, or copies it where there's none. */
export function DailyShare(props: Omit<Parameters<typeof shareText>[0], "origin">) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const text = shareText({ ...props, origin: window.location.origin });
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
      setCopied(false);
    }
  }

  return (
    <div className="daily-share">
      <button type="button" className="daily-share-button" onClick={share}>
        <span aria-hidden="true">↗</span> {t("daily.share")}
      </button>
      <span role="status" className="daily-share-status">
        {copied ? t("daily.copied") : ""}
      </span>
    </div>
  );
}
