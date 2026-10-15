/**
 * Reading a games list exported from somewhere else (a spreadsheet, Grouvee,
 * HowLongToBeat, another tracker) as CSV. Pure: no database, so it's quick to
 * test. Columns are found by their header names; ratings on 5-, 10- or
 * 100-point scales become memcard's 1–10 (half blocks); statuses map onto
 * memcard's; dates must be unambiguous (2024-03-09, 2024/03/09 or
 * "March 9, 2024"), since 03/09/2024 means different days in different places.
 */

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 2000;

export type ImportStatus = "playing" | "finished" | "paused" | "dropped" | "queued" | "wishlist";

export interface ImportRow {
  /** Line in the file (the header is line 1), to point people at a problem. */
  line: number;
  title: string;
  year: number | null;
  platform: string | null;
  status: ImportStatus | null;
  /** 1–10: half blocks. */
  rating: number | null;
  startedOn: string | null;
  finishedOn: string | null;
  review: string | null;
}

type Field =
  | "title"
  | "year"
  | "platform"
  | "status"
  | "rating"
  | "startedOn"
  | "finishedOn"
  | "review";

/** Header names each field is known by, lower case, without punctuation. */
const HEADERS: Record<Field, string[]> = {
  title: ["title", "name", "game", "game title", "game name"],
  year: ["year", "release year", "released", "release date"],
  platform: ["platform", "platforms", "system", "console", "played on"],
  status: ["status", "state", "shelf", "shelves", "list", "progress", "completion"],
  rating: ["rating", "score", "stars", "my rating", "your rating", "my score"],
  startedOn: ["started", "start date", "date started", "started on", "start"],
  finishedOn: [
    "finished",
    "finish date",
    "date finished",
    "finished on",
    "completed",
    "date completed",
    "completion date",
    "beaten",
    "date beaten",
  ],
  review: ["review", "notes", "note", "comment", "comments", "my review", "thoughts"],
};

const clean = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** RFC 4180 CSV: quoted fields, doubled quotes, newlines inside quotes, CRLF, a BOM; also ; or tab separated. */
export function parseCsv(text: string): string[][] {
  const input = text.replace(/^﻿/, "");
  const firstLine = input.slice(0, input.search(/\r?\n|$/));
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const);
  const delimiter = counts.reduce((a, b) => (b[1] > a[1] ? b : a))[0];

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && input[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

/** Which column holds each field, found by header name. */
export function detectColumns(header: string[]): Partial<Record<Field, number>> {
  const names = header.map(clean);
  const found: Partial<Record<Field, number>> = {};
  for (const field of Object.keys(HEADERS) as Field[]) {
    const index = names.findIndex((name) => HEADERS[field].includes(name));
    if (index !== -1 && !Object.values(found).includes(index)) found[field] = index;
  }
  return found;
}

const STATUS_WORDS: [ImportStatus, string[]][] = [
  ["playing", ["playing", "currently playing", "in progress", "now playing", "started"]],
  [
    "finished",
    ["finished", "completed", "complete", "beaten", "beat", "played", "done", "100", "mastered"],
  ],
  ["paused", ["paused", "on hold", "shelved", "hold"]],
  ["dropped", ["dropped", "abandoned", "quit", "gave up", "retired"]],
  [
    "queued",
    [
      "queued",
      "backlog",
      "plan to play",
      "want to play",
      "to play",
      "up next",
      "owned",
      "unplayed",
    ],
  ],
  ["wishlist", ["wishlist", "wish list", "wishlisted", "want to buy"]],
];

export function readStatus(value: string): ImportStatus | null {
  const word = clean(value);
  if (!word) return null;
  for (const [status, words] of STATUS_WORDS) if (words.includes(word)) return status;
  for (const [status, words] of STATUS_WORDS)
    if (words.some((w) => w.length > 3 && word.includes(w))) return status;
  return null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function validDay(y: number, m: number, d: number) {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d)
    return null;
  if (y < 1950 || y > 2100) return null;
  return date.toISOString().slice(0, 10);
}

function monthDay(year?: string, month?: string, day?: string) {
  const index = MONTHS.indexOf(month ?? "");
  return index === -1 ? null : validDay(Number(year), index + 1, Number(day));
}

/** 2024-03-09, 2024/03/09, 2024-03-09T…, "March 9, 2024", "9 March 2024", "Mar 9 2024". */
export function readDate(value: string): string | null {
  const text = value.trim().toLowerCase();
  if (!text) return null;
  let m = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[t\s])/);
  if (m) return validDay(Number(m[1]), Number(m[2]), Number(m[3]));
  m = text.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/);
  if (m) return monthDay(m[3], m[1], m[2]);
  m = text.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/);
  if (m) return monthDay(m[3], m[2], m[1]);
  return null;
}

/** A number from "4.5", "4,5", "8/10", "★★★★", or null. */
function readNumber(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  const stars = text.match(/^[★☆]+$/u);
  if (stars) return [...text].filter((c) => c === "★").length;
  const n = Number((text.split("/")[0] ?? "").replace(",", ".").trim());
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Ratings on the file's scale, turned into 1–10. The scale is guessed from
 * the whole column (a file whose highest rating is 5 rates out of 5), unless
 * a value says it ("8/10").
 */
function ratingScale(values: string[]): number {
  const explicit = values.map((v) => v.match(/\/\s*(\d+)\s*$/)?.[1]).find(Boolean);
  if (explicit) return Number(explicit);
  const max = Math.max(0, ...values.map((v) => readNumber(v) ?? 0));
  return max <= 5 ? 5 : max <= 10 ? 10 : 100;
}

function toRating(value: string, scale: number): number | null {
  const n = readNumber(value);
  if (n === null || n === 0 || n > scale) return null;
  return Math.min(10, Math.max(1, Math.round((n / scale) * 10)));
}

function readYear(value: string): number | null {
  const m = value.match(/\b(19[5-9]\d|20\d\d)\b/);
  return m ? Number(m[1]) : null;
}

export interface ImportFile {
  rows: ImportRow[];
  /** Header names that were understood, by field. */
  columns: Partial<Record<Field, string>>;
  /** Lines left out, and why. */
  skipped: { line: number; reason: "no-title" | "too-many" }[];
}

export class ImportFileError extends Error {}

/** Reads a CSV export into rows memcard understands. */
export function readImportFile(text: string): ImportFile {
  const table = parseCsv(text);
  const [header, ...body] = table;
  if (!header) throw new ImportFileError("The file is empty.");
  const at = detectColumns(header);
  if (at.title === undefined)
    throw new ImportFileError("No title column: name one column Title, Name or Game.");

  const cell = (row: string[], field: Field) => {
    const index = at[field];
    return index === undefined ? "" : (row[index] ?? "").trim();
  };
  const scale = ratingScale(body.map((row) => cell(row, "rating")).filter(Boolean));

  const rows: ImportRow[] = [];
  const skipped: ImportFile["skipped"] = [];
  for (const [i, row] of body.entries()) {
    const line = i + 2;
    const title = cell(row, "title").replace(/\s+/g, " ").slice(0, 200);
    if (!title) {
      skipped.push({ line, reason: "no-title" });
      continue;
    }
    if (rows.length >= MAX_IMPORT_ROWS) {
      skipped.push({ line, reason: "too-many" });
      continue;
    }
    let startedOn = readDate(cell(row, "startedOn"));
    let finishedOn = readDate(cell(row, "finishedOn"));
    if (startedOn && finishedOn && startedOn > finishedOn) startedOn = null;
    const today = new Date().toISOString().slice(0, 10);
    if (finishedOn && finishedOn > today) finishedOn = null;
    if (startedOn && startedOn > today) startedOn = null;
    rows.push({
      line,
      title,
      year: readYear(cell(row, "year")),
      platform: cell(row, "platform").slice(0, 100) || null,
      status: readStatus(cell(row, "status")),
      rating: toRating(cell(row, "rating"), scale),
      startedOn,
      finishedOn,
      review: cell(row, "review").slice(0, 20_000) || null,
    });
  }

  const columns: ImportFile["columns"] = {};
  for (const [field, index] of Object.entries(at))
    columns[field as Field] = (header[index] ?? "").trim();
  return { rows, columns, skipped };
}

/**
 * What an imported row becomes when nothing says otherwise: a rating, review
 * or finish date means it was played through; a start date alone, that it's
 * being played; a bare title, that it's in the queue.
 */
export function impliedStatus(
  row: Pick<ImportRow, "status" | "rating" | "review" | "startedOn" | "finishedOn">,
): ImportStatus {
  if (row.status) return row.status;
  if (row.finishedOn || row.rating || row.review) return "finished";
  if (row.startedOn) return "playing";
  return "queued";
}
