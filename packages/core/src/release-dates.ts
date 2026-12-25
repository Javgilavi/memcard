/**
 * Release dates (`games.first_released_on`, YYYY-MM-DD) that only say the year. Wikidata's say it
 * as 1 January. A game a store says is still to come gets 31 December instead, so that it stays
 * among those to come until it has a day. The few that really come out on those two days are shown
 * with their year alone, which is true too.
 */
const ONLY_YEAR = /-(01-01|12-31)$/;

/** Whether a release date says the year and nothing more. */
export const onlyYear = (date: string) => ONLY_YEAR.test(date);

/** The day that is `days` after a date, or before it if negative. */
export function dayAfter(date: string, days: number) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/**
 * Whether a game with this date is out for certain. One dated with the year alone may be out or
 * not, until that year has passed.
 */
export const surelyOut = (date: string | null, today: string) =>
  date !== null && date <= today && !(onlyYear(date) && date > yearBefore(today));

/** The same day a year before (28 February for the 29th). */
const yearBefore = (date: string) =>
  `${Number(date.slice(0, 4)) - 1}${date.slice(4).replace("02-29", "02-28")}`;
