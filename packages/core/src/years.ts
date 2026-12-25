import { saves } from "@memcard/db/schema";
import { and, gte, lt, type SQL } from "drizzle-orm";

// Not exported from index.ts: what Wrapped (wrapped.ts) and yearly goals (goals.ts) share, so that
// both count the same games as finished in a year.

export function yearBounds(year: number) {
  return {
    from: `${year}-01-01`,
    to: `${year + 1}-01-01`,
    fromTs: new Date(Date.UTC(year, 0, 1)),
    toTs: new Date(Date.UTC(year + 1, 0, 1)),
  };
}

/** Saves with a finish date in the year. */
export function finishedIn(year: number) {
  const { from, to } = yearBounds(year);
  return and(gte(saves.finishedOn, from), lt(saves.finishedOn, to)) as SQL;
}
