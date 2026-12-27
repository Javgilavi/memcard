import type { MonthInReview } from "@memcard/core";
import { formatMonthName } from "./format";
import { yearGames } from "./wrapped";

/** A player's month in games ("YYYY-MM"). The release calendar's months are `monthPath` in lib/calendar.ts. */
export const playedMonthPath = (handle: string, month: string) =>
  `/u/${encodeURIComponent(handle)}/months/${month}`;

/** "December", for "2026-12". */
export const monthName = (month: string) => formatMonthName(Number(month.slice(5)));

/** Changes with what the picture shows, so that a copy from before is never used. */
export const monthStoryVersion = (review: MonthInReview) =>
  [
    review.games,
    review.finished,
    review.minutes,
    ...review.days.map(({ day, game, finished }) =>
      [Number(day.slice(8)), game.id.slice(0, 3), finished ? "f" : ""].join(""),
    ),
    // Without a date, a game is in the month and on no day of it.
    ...yearGames(review)
      .slice(0, 4)
      .map((game) => game.id.slice(0, 3)),
  ].join("-");

/** The days of a month, "YYYY-MM-DD", and how many of its first week come before the first (weeks start on Monday). */
export function calendarOf(month: string) {
  const [year = 0, number = 0] = month.split("-").map(Number);
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return {
    before: (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7,
    days: Array.from({ length }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  };
}
