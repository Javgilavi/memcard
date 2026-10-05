import { isValidDay, utcDay } from "@memcard/core";

/** Date override exists only in local development and never affects production. */
export function selectedDailyDay(requested?: string) {
  if (process.env.NODE_ENV === "development" && requested && isValidDay(requested)) {
    return requested;
  }
  return utcDay();
}
