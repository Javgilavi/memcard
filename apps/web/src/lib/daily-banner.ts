/** The cookie that hides Home's daily banner for the rest of a (UTC) puzzle day. Its value is that day. */
export const DAILY_HIDDEN_COOKIE = "memcard-daily-hidden";
/** A day and a bit: the page compares the value with today's puzzle, so it can outlast the day. */
export const DAILY_HIDDEN_SECONDS = 60 * 60 * 26;
