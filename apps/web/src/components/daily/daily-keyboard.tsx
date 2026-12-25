"use client";

import { t } from "@/lib/i18n";

export type LetterState = "correct" | "present" | "absent";

const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
const RANK: Record<LetterState, number> = { absent: 0, present: 1, correct: 2 };

/** The best thing each tried letter has shown: right spot beats in the word beats not in it. */
export function letterStates(guesses: { value: string; marks: LetterState[] | null }[]) {
  const states = new Map<string, LetterState>();
  for (const guess of guesses) {
    if (!guess.marks) continue;
    [...guess.value.toUpperCase()].forEach((letter, i) => {
      const mark = guess.marks?.[i];
      if (!mark) return;
      const known = states.get(letter);
      if (!known || RANK[mark] > RANK[known]) states.set(letter, mark);
    });
  }
  return states;
}

/** What a letter turned out to be, in words. */
export const LETTER_LABELS = {
  correct: "daily.keyCorrect",
  present: "daily.keyPresent",
  absent: "daily.keyAbsent",
} as const;

/**
 * The on-screen keyboard of the word puzzle, like Wordle's: each letter already tried shows what
 * it turned out to be, so what's left to try is easy to see. Typing on a real keyboard still works
 * (the input underneath); these keys type into the same guess.
 */
export function DailyKeyboard({
  states,
  disabled,
  onLetter,
  onEnter,
  onBackspace,
}: {
  states: Map<string, LetterState>;
  disabled: boolean;
  onLetter: (letter: string) => void;
  onEnter: () => void;
  onBackspace: () => void;
}) {
  return (
    <fieldset className="daily-keyboard">
      <legend className="sr-only">{t("daily.keyboard")}</legend>
      {ROWS.map((row, index) => (
        <div key={row} className="daily-keyboard-row">
          {index === 2 ? (
            <button
              type="button"
              className="daily-key is-wide"
              onClick={onEnter}
              disabled={disabled}
            >
              {t("daily.enter")}
            </button>
          ) : null}
          {[...row].map((letter) => {
            const state = states.get(letter);
            return (
              <button
                key={letter}
                type="button"
                className={`daily-key${state ? ` is-${state}` : ""}`}
                onClick={() => onLetter(letter)}
                disabled={disabled}
                aria-label={state ? t(LETTER_LABELS[state], { letter }) : letter}
              >
                {letter}
              </button>
            );
          })}
          {index === 2 ? (
            <button
              type="button"
              className="daily-key is-wide"
              onClick={onBackspace}
              disabled={disabled}
              aria-label={t("daily.backspace")}
            >
              <span aria-hidden="true">⌫</span>
            </button>
          ) : null}
        </div>
      ))}
    </fieldset>
  );
}
