import type { DailyResult, DailyState } from "@memcard/core";

/**
 * The puzzles someone without an account has played. They live in their browser only (its storage
 * can be blocked, and then they last as long as the page) and move to their account when they sign
 * in.
 */
const KEY = "memcard:daily";

interface Kept {
  guesses: string[];
  /** Null until it's over. */
  solved: boolean | null;
}

/** What's stored, as it is: it only changes when they do. */
export function storedGuesses() {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

/** Every puzzle that's kept, by its day. */
function read(stored = storedGuesses()): Map<string, Kept> {
  const kept = new Map<string, Kept>();
  try {
    for (const [day, puzzle] of Object.entries<Partial<Kept> | null>(JSON.parse(stored || "{}"))) {
      if (!Array.isArray(puzzle?.guesses) || puzzle.guesses.length === 0) continue;
      const solved = typeof puzzle.solved === "boolean" ? puzzle.solved : null;
      kept.set(day, { guesses: puzzle.guesses.map(String), solved });
    }
  } catch {}
  return kept;
}

export const readGuesses = (day: string) => read().get(day)?.guesses ?? [];

/** All of them, the latest day first. */
export const allGuesses = () =>
  [...read()]
    .map(([day, { guesses }]) => ({ day, guesses }))
    .sort((a, b) => b.day.localeCompare(a.day));

/** How each went, for the calendar. */
export const keptResults = (stored: string): DailyResult[] =>
  [...read(stored)].map(([day, { guesses, solved }]) => ({ day, tries: guesses.length, solved }));

export function keepGuesses({ day, guesses, finished, solved }: DailyState) {
  const kept = read().set(day, {
    guesses: guesses.map(({ value }) => value),
    solved: finished ? solved : null,
  });
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {}
}

export function forgetGuesses() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
