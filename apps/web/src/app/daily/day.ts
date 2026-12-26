import { dailyIsOut, isValidDay } from "@memcard/core";

/** Whether a day's puzzle can be played. On a developer's machine, those to come too. */
export function playableDay(day: string) {
  return dailyIsOut(day) || (process.env.NODE_ENV === "development" && isValidDay(day));
}

/** Seconds until the next puzzle, for as long as what says "the one of today" may be kept. */
export function dailySecondsLeft() {
  return 86_400 - (Math.floor(Date.now() / 1000) % 86_400);
}

/** A day's puzzle, asked for by its day, doesn't change: the CDN keeps it for a month. */
export const DAY_FOR_GOOD = {
  "Vercel-CDN-Cache-Control": `max-age=${30 * 86_400}`,
};
