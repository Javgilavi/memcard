import { listMonthReleases, parseMonth, utcDay } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";

/** A month long gone has thousands of games: its best known. One to come has them all. */
const PAST_GAMES = 60;
const COMING_GAMES = 120;

/** A month of the calendar by its address, the best-known games first, or null if it isn't one. */
export const loadMonth = cache(async (address: string) => {
  const today = utcDay();
  const month = parseMonth(address, today);
  if (!month) return null;
  const past = month < today.slice(0, 7);
  const found = await listMonthReleases(getDb(), month, past ? PAST_GAMES : COMING_GAMES);
  return { month, past, today, ...found };
});
