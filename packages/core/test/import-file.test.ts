import { describe, expect, it } from "vitest";
import {
  detectColumns,
  ImportFileError,
  impliedStatus,
  parseCsv,
  readDate,
  readImportFile,
  readStatus,
} from "../src/index.ts";

describe("parseCsv", () => {
  it("handles quotes, doubled quotes, newlines inside quotes, CRLF and a BOM", () => {
    const text = '﻿Title,Review\r\n"Hades","Loved it, ""a lot""\nreally"\r\nCeleste,\r\n';
    expect(parseCsv(text)).toEqual([
      ["Title", "Review"],
      ["Hades", 'Loved it, "a lot"\nreally'],
      ["Celeste", ""],
    ]);
  });

  it("reads semicolon and tab separated files, and skips blank lines", () => {
    expect(parseCsv("Name;Score\nTunic;8\n\n")).toEqual([
      ["Name", "Score"],
      ["Tunic", "8"],
    ]);
    expect(parseCsv("Game\tRating\nInside\t4")).toEqual([
      ["Game", "Rating"],
      ["Inside", "4"],
    ]);
  });
});

describe("reading an export", () => {
  it("finds columns by their names, whatever they're called", () => {
    expect(
      detectColumns(["Game Name", "Platform", "My Rating", "Date Completed", "Notes"]),
    ).toEqual({ title: 0, platform: 1, rating: 2, finishedOn: 3, review: 4 });
  });

  it("reads statuses from other trackers' words", () => {
    expect(readStatus("Beaten")).toBe("finished");
    expect(readStatus("Currently Playing")).toBe("playing");
    expect(readStatus("Backlog")).toBe("queued");
    expect(readStatus("On Hold")).toBe("paused");
    expect(readStatus("Abandoned")).toBe("dropped");
    expect(readStatus("Wishlist")).toBe("wishlist");
    expect(readStatus("¯\\_(ツ)_/¯")).toBeNull();
  });

  it("takes only unambiguous dates", () => {
    expect(readDate("2024-03-09")).toBe("2024-03-09");
    expect(readDate("2024/3/9")).toBe("2024-03-09");
    expect(readDate("2024-03-09T18:00:00Z")).toBe("2024-03-09");
    expect(readDate("March 9, 2024")).toBe("2024-03-09");
    expect(readDate("9 Mar 2024")).toBe("2024-03-09");
    expect(readDate("03/09/2024")).toBeNull(); // March 9th or 3 September?
    expect(readDate("2024-02-30")).toBeNull();
    expect(readDate("soon")).toBeNull();
  });

  it("turns 5-, 10- and 100-point ratings into half blocks", () => {
    const outOf5 = readImportFile("Title,Rating\nA,5\nB,3.5\nC,0.5\nD,");
    expect(outOf5.rows.map((r) => r.rating)).toEqual([10, 7, 1, null]);
    const outOf10 = readImportFile("Title,Score\nA,10\nB,7\nC,6.5");
    expect(outOf10.rows.map((r) => r.rating)).toEqual([10, 7, 7]);
    const outOf100 = readImportFile("Title,Score\nA,95\nB,40");
    expect(outOf100.rows.map((r) => r.rating)).toEqual([10, 4]);
    const explicit = readImportFile("Title,Rating\nA,4/5\nB,★★★");
    expect(explicit.rows.map((r) => r.rating)).toEqual([8, 6]);
  });

  it("reads a whole file, skipping rows without a title", () => {
    const file = readImportFile(
      [
        "Title,Platform,Status,Rating,Started,Finished,Review,Year",
        'Hades,PC,Completed,5,2024-01-02,2024-02-03,"Every run, different.",2020',
        ",PC,Backlog,,,,,",
        "Celeste,Switch,Backlog,,,,,2018",
        "Late,PC,Completed,,2025-05-05,2025-01-01,,",
      ].join("\n"),
    );
    expect(file.columns).toMatchObject({ title: "Title", status: "Status", year: "Year" });
    expect(file.skipped).toEqual([{ line: 3, reason: "no-title" }]);
    expect(file.rows).toEqual([
      {
        line: 2,
        title: "Hades",
        year: 2020,
        platform: "PC",
        status: "finished",
        rating: 10,
        startedOn: "2024-01-02",
        finishedOn: "2024-02-03",
        review: "Every run, different.",
      },
      expect.objectContaining({ line: 4, title: "Celeste", status: "queued", rating: null }),
      // A start after the finish is dropped; the finish date is kept.
      expect.objectContaining({ line: 5, startedOn: null, finishedOn: "2025-01-01" }),
    ]);
  });

  it("explains a file it can't use", () => {
    expect(() => readImportFile("")).toThrow(ImportFileError);
    expect(() => readImportFile("Platform,Rating\nPC,4")).toThrow(/title column/);
  });

  it("caps the number of rows", () => {
    const text = `Title\n${Array.from({ length: 2005 }, (_, i) => `Game ${i}`).join("\n")}`;
    const file = readImportFile(text);
    expect(file.rows).toHaveLength(2000);
    expect(file.skipped).toHaveLength(5);
    expect(file.skipped[0]).toEqual({ line: 2002, reason: "too-many" });
  });

  it("guesses what a row means when there's no status", () => {
    const blank = { status: null, rating: null, review: null, startedOn: null, finishedOn: null };
    expect(impliedStatus(blank)).toBe("queued");
    expect(impliedStatus({ ...blank, rating: 8 })).toBe("finished");
    expect(impliedStatus({ ...blank, startedOn: "2024-01-01" })).toBe("playing");
    expect(impliedStatus({ ...blank, status: "dropped", rating: 2 })).toBe("dropped");
  });
});
