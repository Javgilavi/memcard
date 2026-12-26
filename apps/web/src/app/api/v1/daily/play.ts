import { isCoreError, playAsVisitor } from "@memcard/core";
import { cachedDailyPuzzle } from "@/lib/catalogue-cache";

export const refuse = (error: string, status: number) => Response.json({ error }, { status });

/** What was sent, whatever it is. */
export const readBody = (request: Request): Promise<{ day?: unknown; guesses?: unknown }> =>
  request.json().then(Object, () => ({}));

/**
 * What some guesses show of a day's puzzle, for someone without an account. They stay in the
 * browser; nothing is saved here.
 */
export async function play(day: string, guesses: unknown) {
  if (!Array.isArray(guesses) || !guesses.every((guess) => typeof guess === "string")) {
    return refuse('Send { "day": "YYYY-MM-DD", "guesses": ["…"] }', 400);
  }
  try {
    return Response.json(playAsVisitor(await cachedDailyPuzzle(day), guesses));
  } catch (error) {
    if (isCoreError(error)) return refuse(error.message, 422);
    throw error;
  }
}
