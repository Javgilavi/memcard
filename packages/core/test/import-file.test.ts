import { describe, expect, it } from "vitest";
import {
  decodeImportFile,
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
    expect(() => readImportFile("Platform,Rating\nPC,4")).toThrow(
      expect.objectContaining({ code: "no-title" }),
    );
    // An unclosed quote would swallow the rest of the file: say where it opened.
    expect(() => readImportFile('Title,Rating\n"Heavy Rain,4\nCeleste,5\nTunic,3')).toThrow(
      expect.objectContaining({ code: "unclosed-quote", line: 2 }),
    );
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

  it("doesn't read negated statuses as their opposite", () => {
    expect(readStatus("Not started")).toBe("queued");
    expect(readStatus("Never played")).toBe("queued");
    expect(readStatus("Haven't played")).toBe("queued");
    for (const value of ["Not finished", "Unfinished", "Incomplete", "Not completed", "Unbeaten"])
      expect(readStatus(value)).toBeNull();
    expect(readStatus("Completed 100%")).toBe("finished");
    // A negation elsewhere doesn't turn the status around.
    expect(readStatus("Completed (no DLC)")).toBe("finished");
    expect(readStatus("Beaten - no 100%")).toBe("finished");
    expect(readStatus("Did not finish")).toBe("dropped");
    expect(readStatus("Didn't finish")).toBe("dropped");
    expect(readStatus("DNF")).toBe("dropped");
    expect(readStatus("Complete")).toBe("finished");
  });

  it("points at the real line, after multi-line reviews and blank lines", () => {
    const file = readImportFile('Title,Review\nA,"l1\nl2\n\nl4"\n\n,no title here\nB,');
    expect(file.rows.map((r) => [r.title, r.line])).toEqual([
      ["A", 2],
      ["B", 8],
    ]);
    expect(file.skipped).toEqual([{ line: 7, reason: "no-title" }]);
  });

  it("finds the separator outside quotes, and reads CR-only line ends", () => {
    expect(parseCsv('"Title";"Notes, thoughts"\nHades;good')).toEqual([
      ["Title", "Notes, thoughts"],
      ["Hades", "good"],
    ]);
    expect(parseCsv("Title,Rating\rHades,5\rTunic,4")).toEqual([
      ["Title", "Rating"],
      ["Hades", "5"],
      ["Tunic", "4"],
    ]);
  });

  it("reads a yes/no Completed column as finished or not", () => {
    const file = readImportFile(
      "Title,Completed,Rating\nHades,Yes,\nTunic,No,\nCeleste,,\nHollow Knight,No,8",
    );
    expect(file.rows.map((r) => [r.title, r.status, r.finishedOn])).toEqual([
      ["Hades", "finished", null],
      ["Tunic", null, null],
      ["Celeste", null, null],
      // Not finished, but rated: being played, never "finished" because of the rating.
      ["Hollow Knight", "playing", null],
    ]);
  });

  it("reports the rating scale it guessed, and takes another one", () => {
    const guessed = readImportFile("Title,Score\nA,5\nB,4");
    expect(guessed.ratingScale).toBe(5);
    expect(guessed.rows.map((r) => r.rating)).toEqual([10, 8]);
    const outOf10 = readImportFile("Title,Score\nA,5\nB,4", { ratingScale: 10 });
    expect(outOf10.rows.map((r) => r.rating)).toEqual([5, 4]);
    expect(readImportFile("Title\nA").ratingScale).toBeNull();
    // A value naming its own scale keeps it.
    const mixed = readImportFile("Title,Rating\nA,8/10\nB,4", { ratingScale: 5 });
    expect(mixed.rows.map((r) => r.rating)).toEqual([8, 8]);
  });

  it("decodes Windows and UTF-16 exports, not just UTF-8", () => {
    const latin1 = new Uint8Array([0x50, 0x6f, 0x6b, 0xe9, 0x6d, 0x6f, 0x6e]); // "Pokémon" in Windows-1252
    expect(decodeImportFile(latin1)).toBe("Pokémon");
    const utf8 = new TextEncoder().encode("Pokémon");
    expect(decodeImportFile(utf8)).toBe("Pokémon");
    const utf16 = new Uint8Array([0xff, 0xfe, ...[..."Hi"].flatMap((c) => [c.charCodeAt(0), 0])]);
    expect(decodeImportFile(utf16)).toBe("Hi");
  });

  it("leaves out dates in the future", () => {
    expect(readDate("2999-01-01")).toBeNull();
  });
});
