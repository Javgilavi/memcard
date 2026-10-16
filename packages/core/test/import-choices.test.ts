import { describe, expect, it } from "vitest";
import {
  chooseGame,
  type ImportChoiceRow,
  type ImportDecision,
  importProgress,
  leftOut,
  rowState,
  rowsToImport,
} from "../src/import-choices.ts";

const row = (line: number, match: ImportChoiceRow["match"]): ImportChoiceRow => ({
  line,
  status: "queued",
  platform: "PC",
  rating: null,
  startedOn: null,
  finishedOn: null,
  review: null,
  match,
});
const game = (id: string, owned = false) => ({ id, owned });

describe("import choices", () => {
  const rows = [
    row(2, { ...game("a"), exact: true }),
    row(3, { ...game("b"), exact: false }),
    row(4, null),
    row(5, null),
    row(6, { ...game("e", true), exact: true }),
  ];

  it("starts with matches in, games the player has skipped, and the rest to resolve", () => {
    const none = new Map<number, ImportDecision>();
    expect(importProgress(rows, none)).toEqual({
      matched: 2,
      chosen: 0,
      skipped: 1,
      unresolved: 2,
    });
    expect(rowsToImport(rows, none).map((r) => r.gameId)).toEqual(["a", "b"]);
    // The game the player already has is kept, not "left out" by them.
    expect(leftOut(rows, none)).toEqual({ owned: 1, leftOut: 2 });
  });

  it("uses games picked by hand, in place of a close match too, and leaves skipped rows out", () => {
    const decisions = new Map<number, ImportDecision>([
      [3, chooseGame(game("x"))],
      [4, chooseGame(game("y"))],
      [5, { skip: true }],
    ]);
    expect(importProgress(rows, decisions)).toEqual({
      matched: 1,
      chosen: 2,
      skipped: 2,
      unresolved: 0,
    });
    expect(rowsToImport(rows, decisions)).toEqual([
      expect.objectContaining({ gameId: "a", byHand: false, platform: "PC" }),
      expect.objectContaining({ gameId: "x", byHand: true }),
      expect.objectContaining({ gameId: "y", byHand: true }),
    ]);
  });

  it("starts a picked game the player already has as skipped, and lets them tick it back", () => {
    const owned = chooseGame(game("z", true));
    expect(rowState(rows[2] as ImportChoiceRow, new Map([[4, owned]]))).toBe("skipped");
    const ticked = new Map([[4, { ...owned, skip: false }]]);
    expect(rowState(rows[2] as ImportChoiceRow, ticked)).toBe("chosen");
    expect(rowsToImport([rows[2] as ImportChoiceRow], ticked)).toMatchObject([{ gameId: "z" }]);
  });
});
