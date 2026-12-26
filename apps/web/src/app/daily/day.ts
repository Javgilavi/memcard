import { isValidDay, utcDay } from "@memcard/core";

/** Date override exists only in local development and never affects production. */
export function selectedDailyDay(requested?: string) {
  if (process.env.NODE_ENV === "development" && requested && isValidDay(requested)) {
    return requested;
  }
  return utcDay();
}

/** Seconds until the next puzzle, for as long as today's may be kept. */
export function dailySecondsLeft() {
  return 86_400 - (Math.floor(Date.now() / 1000) % 86_400);
}
