/**
 * Today's guesses of someone without an account. They live in the browser only (its storage can be
 * blocked, and then they last as long as the page) and move to their account when they sign in.
 */
const KEY = "memcard:daily";

interface KeptGuesses {
  day: string;
  guesses: string[];
}

export function readGuesses(): KeptGuesses | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (typeof kept?.day !== "string" || !Array.isArray(kept.guesses)) return null;
    return { day: kept.day, guesses: kept.guesses.map(String) };
  } catch {
    return null;
  }
}

export function keepGuesses(kept: KeptGuesses) {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {}
}

export function forgetGuesses() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
