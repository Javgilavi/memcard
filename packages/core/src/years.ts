import { saves } from "@memcard/db/schema";
import { and, gte, isNull, lt, or, type SQL } from "drizzle-orm";

// Not exported from index.ts: what Wrapped (wrapped.ts), yearly goals (goals.ts) and rating rows
// (tiers.ts) share, so that all of them count the same games in a year.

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

export function startedIn(year: number) {
  const { from, to } = yearBounds(year);
  return and(gte(saves.startedOn, from), lt(saves.startedOn, to)) as SQL;
}

/** Finished or started in the year: a game from December to January is in both. */
export function datedIn(year: number) {
  return or(finishedIn(year), startedIn(year)) as SQL;
}

/** Undated, and logged here in the year (an import's logging date says nothing about the year). */
export function loggedIn(year: number) {
  const { fromTs, toTs } = yearBounds(year);
  return and(
    isNull(saves.finishedOn),
    isNull(saves.startedOn),
    isNull(saves.importedAt),
    gte(saves.createdAt, fromTs),
    lt(saves.createdAt, toTs),
  ) as SQL;
}

/** Where a save's rating belongs: the year it was dated in, or logged in when undated. */
export function ratedIn(year: number) {
  return or(datedIn(year), loggedIn(year)) as SQL;
}
