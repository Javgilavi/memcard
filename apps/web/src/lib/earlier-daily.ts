import type { DailyResult } from "@memcard/core";
import { dayAfter } from "@memcard/core/release-dates";

/** The latest daily puzzle before a day that someone hasn't finished, back to the `first` one. */
export function earlierDaily(day: string, first: string, results: DailyResult[]) {
  const over = new Set(results.filter(({ solved }) => solved !== null).map((one) => one.day));
  for (let at = dayAfter(day, -1); at >= first; at = dayAfter(at, -1)) if (!over.has(at)) return at;
  return null;
}
