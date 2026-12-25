/**
 * Games a player skipped while rating (/rate): it goes on with others next time, and they don't
 * count in the invitations to rate. A cookie, with the first characters of each id one after
 * another: enough to tell a player's games apart, and it stays small.
 */
export const RATE_SKIPS_COOKIE = "memcard-rate-skips";
export const RATE_SKIPS_SECONDS = 60 * 60 * 24 * 90;
const LENGTH = 6;
const MOST = 150;

export const readRateSkips = (cookie: string | undefined) => cookie?.match(/[0-9a-f]{6}/g) ?? [];

/** The cookie's value once `gameId` is skipped too; the oldest go when there are too many. */
export function addRateSkip(cookie: string | undefined, gameId: string) {
  const id = gameId.slice(0, LENGTH);
  return [...readRateSkips(cookie).filter((other) => other !== id), id].slice(-MOST).join("");
}
