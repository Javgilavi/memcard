/**
 * What the player decides in an import's preview: keep the game matching
 * found, pick another one by hand, or skip the row. Pure: safe to import from
 * client code via `@memcard/core/import-choices`, so the preview's counts and
 * the rows it sends are worked out by the same rules the tests check. The
 * server still validates every id it receives (`importRows`, `getImportChoice`).
 */
import type { ImportStatus } from "./import-file.ts";

/** A game in the preview: found by matching or chosen by hand. */
export interface ImportGame {
  id: string;
  /** Already in the player's games: importing leaves it as it is. */
  owned: boolean;
}

/** The parts of a preview row the decisions need. */
export interface ImportChoiceRow {
  line: number;
  status: ImportStatus;
  platform: string | null;
  rating: number | null;
  startedOn: string | null;
  finishedOn: string | null;
  review: string | null;
  match: (ImportGame & { exact: boolean }) | null;
}

/** The player's decision for one row; a row without one keeps what matching found. */
export interface ImportDecision<G extends ImportGame = ImportGame> {
  /** Picked by hand, in place of the match (or of nothing found). */
  game?: G;
  /** Left out of the import. */
  skip: boolean;
}

export type ImportRowState = "matched" | "chosen" | "skipped" | "unresolved";

/** A row's decision before the player touches it: games they already have start skipped. */
export function initialDecision<G extends ImportGame>(
  row: Pick<ImportChoiceRow, "match">,
): ImportDecision<G> {
  return { skip: row.match?.owned ?? false };
}

export function decisionFor<G extends ImportGame>(
  row: Pick<ImportChoiceRow, "line" | "match">,
  decisions: ReadonlyMap<number, ImportDecision<G>>,
): ImportDecision<G> {
  return decisions.get(row.line) ?? initialDecision<G>(row);
}

/** The game a row will import as, if any (skipped or not). */
export function chosenGame(
  row: Pick<ImportChoiceRow, "line" | "match">,
  decisions: ReadonlyMap<number, ImportDecision>,
): ImportGame | null {
  return decisionFor(row, decisions).game ?? row.match;
}

/** Picking a game by hand includes the row, unless the player already has that game. */
export function chooseGame<G extends ImportGame>(game: G): ImportDecision<G> {
  return { game, skip: game.owned };
}

export function rowState(
  row: Pick<ImportChoiceRow, "line" | "match">,
  decisions: ReadonlyMap<number, ImportDecision>,
): ImportRowState {
  const decision = decisionFor(row, decisions);
  if (decision.skip) return "skipped";
  if (decision.game) return "chosen";
  return row.match ? "matched" : "unresolved";
}

export type ImportProgress = Record<ImportRowState, number>;

/** How many rows are matched, chosen by hand, skipped and still without a game. */
export function importProgress(
  rows: Pick<ImportChoiceRow, "line" | "match">[],
  decisions: ReadonlyMap<number, ImportDecision>,
): ImportProgress {
  const progress: ImportProgress = { matched: 0, chosen: 0, skipped: 0, unresolved: 0 };
  for (const row of rows) progress[rowState(row, decisions)]++;
  return progress;
}

/**
 * Rows the import won't send: games the player already has (left as they are)
 * apart from the ones they skipped or found no game for.
 */
export function leftOut(
  rows: Pick<ImportChoiceRow, "line" | "match">[],
  decisions: ReadonlyMap<number, ImportDecision>,
) {
  let owned = 0;
  let others = 0;
  for (const row of rows) {
    const state = rowState(row, decisions);
    if (state === "skipped" && chosenGame(row, decisions)?.owned) owned++;
    else if (state === "skipped" || state === "unresolved") others++;
  }
  return { owned, leftOut: others };
}

/** What the import sends: an id and the file's details for every matched or chosen row. */
export function rowsToImport(
  rows: ImportChoiceRow[],
  decisions: ReadonlyMap<number, ImportDecision>,
) {
  return rows.flatMap((row) => {
    const state = rowState(row, decisions);
    const game = chosenGame(row, decisions);
    if ((state !== "matched" && state !== "chosen") || !game) return [];
    return [
      {
        gameId: game.id,
        status: row.status,
        platform: row.platform,
        rating: row.rating,
        startedOn: row.startedOn,
        finishedOn: row.finishedOn,
        review: row.review,
        byHand: state === "chosen",
      },
    ];
  });
}
