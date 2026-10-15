/**
 * Reading a games list exported from somewhere else (a spreadsheet, Grouvee,
 * HowLongToBeat, another tracker) as CSV. Pure: no database, so it's quick to
 * test. Columns are found by their header names; ratings on 5-, 10- or
 * 100-point scales become memcard's 1–10 (half blocks); statuses map onto
 * memcard's; dates must be unambiguous (2024-03-09, 2024/03/09 or
 * "March 9, 2024"), since 03/09/2024 means different days in different places.
 */
import { latestAllowedDate } from "./validation.ts";

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 2000;
export const RATING_SCALES = [5, 10, 100] as const;
export type RatingScale = (typeof RATING_SCALES)[number];

export type ImportStatus = "playing" | "finished" | "paused" | "dropped" | "queued" | "wishlist";

export interface ImportRow {
  /** Line in the file where the row starts (the header is line 1), to point people at it. */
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

export type ImportFileProblem = "empty" | "no-title" | "unclosed-quote";

/** A file that can't be read; `code` picks the message, `line` says where. */
export class ImportFileError extends Error {
  constructor(
    readonly code: ImportFileProblem,
    readonly line?: number,
  ) {
    super(line ? `${code} (line ${line})` : code);
    this.name = "ImportFileError";
  }
}

/**
 * Text from the uploaded bytes: UTF-8 (with or without a BOM), UTF-16 with a
 * BOM (Excel's "Unicode Text"), or else Windows-1252 (Excel's plain CSV on
 * Windows), so "Pokémon" survives either way.
 */
export function decodeImportFile(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** The separator: whichever of , ; or tab the first record uses most outside quotes (; then tab on a tie). */
function detectDelimiter(input: string) {
  const counts = new Map([
    [";", 0],
    ["\t", 0],
    [",", 0],
  ]);
  let quoted = false;
  for (const c of input) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === "\n" || c === "\r")) break;
    else if (!quoted && counts.has(c)) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  let best = ",";
  let most = 0;
  for (const [d, n] of counts) if (n > most) [best, most] = [d, n];
  return best;
}

/**
 * RFC 4180 CSV: quoted fields, doubled quotes, newlines inside quotes, CRLF,
 * CR or LF line ends, a BOM; also ; or tab separated. Each record keeps the
 * line it starts on; blank records are dropped.
 */
export function parseCsvRecords(text: string): { line: number; cells: string[] }[] {
  const input = text.replace(/^﻿/, "");
  const delimiter = detectDelimiter(input);
  const records: { line: number; cells: string[] }[] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  let quoteLine = 1;
  const endRow = () => {
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) records.push({ line: rowLine, cells: row });
    row = [];
    field = "";
  };
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === "\n" || (c === "\r" && input[i + 1] !== "\n")) line++;
    if (quoted) {
      if (c === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field.trim() === "") {
      quoted = true;
      quoteLine = line;
      field = "";
    } else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && input[i + 1] === "\n") {
        i++;
        line++;
      }
      endRow();
      rowLine = line;
    } else field += c;
  }
  if (quoted) throw new ImportFileError("unclosed-quote", quoteLine);
  if (field !== "" || row.length > 0) endRow();
  return records;
}

/** The cells only, for when line numbers don't matter. */
export function parseCsv(text: string): string[][] {
  return parseCsvRecords(text).map((r) => r.cells);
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
  [
    "dropped",
    [
      "dropped",
      "abandoned",
      "quit",
      "gave up",
      "retired",
      "did not finish",
      "didn t finish",
      "dnf",
    ],
  ],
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
      "not started",
      "not played",
      "never played",
      "haven t played",
      "not yet played",
    ],
  ],
  ["wishlist", ["wishlist", "wish list", "wishlisted", "want to buy"]],
];

/** Words that turn the status right after them around ("not finished", "never played"). */
const NEGATORS = new Set(["not", "never", "no", "haven t", "hasn t", "didn t", "don t", "isn t"]);
/** Single words that are a negated status themselves: such a value says nothing sure. */
const NEGATED = new Set(["unfinished", "incomplete", "uncompleted", "uncomplete", "unbeaten"]);

export function readStatus(value: string): ImportStatus | null {
  const text = clean(value);
  if (!text) return null;
  // Whole values first, including the negated ones that do have a clear meaning.
  for (const [status, words] of STATUS_WORDS) if (words.includes(text)) return status;
  if (text.split(" ").some((w) => NEGATED.has(w))) return null;
  // Then a known phrase as whole words inside a longer value ("Completed 100%"), unless a
  // negation comes right before it ("not finished"); one elsewhere ("Completed (no DLC)")
  // doesn't turn it around.
  const padded = ` ${text} `;
  for (const [status, phrases] of STATUS_WORDS)
    for (const phrase of phrases) {
      if (phrase.length <= 3) continue;
      const at = padded.indexOf(` ${phrase} `);
      if (at === -1) continue;
      const before = padded.slice(0, at).trim();
      if ([...NEGATORS].some((n) => before === n || before.endsWith(` ${n}`))) return null;
      return status;
    }
  return null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function validDay(y: number, m: number, d: number) {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d)
    return null;
  if (y < 1950) return null;
  const day = date.toISOString().slice(0, 10);
  // Never in the future: a save can't be finished tomorrow (memcard's own rule for logging).
  return day > latestAllowedDate() ? null : day;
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
 * The rating scale, guessed from the whole column (a file whose highest
 * rating is 5 rates out of 5) unless a value says it ("8/10"). The guess is
 * shown in the preview and can be changed.
 */
function guessRatingScale(values: string[]): RatingScale {
  const explicit = Number(values.map((v) => v.match(/\/\s*(\d+)\s*$/)?.[1]).find(Boolean));
  if (RATING_SCALES.includes(explicit as RatingScale)) return explicit as RatingScale;
  const max = Math.max(0, ...values.map((v) => readNumber(v) ?? 0));
  return max <= 5 ? 5 : max <= 10 ? 10 : 100;
}

function toRating(value: string, fileScale: number): number | null {
  const n = readNumber(value);
  // A value that names its own scale ("8/10") keeps it, whatever the file's.
  const own = Number(value.match(/\/\s*(\d+)\s*$/)?.[1]);
  const scale = own > 0 ? own : fileScale;
  if (n === null || n === 0 || n > scale) return null;
  return Math.min(10, Math.max(1, Math.round((n / scale) * 10)));
}

function readYear(value: string): number | null {
  const m = value.match(/\b(19[5-9]\d|20\d\d)\b/);
  return m ? Number(m[1]) : null;
}

const YES = new Set(["yes", "y", "true", "x", "1", "✓", "✔", "✅"]);
const NO = new Set(["no", "n", "false", "0", ""]);

export interface ImportFile {
  rows: ImportRow[];
  /** Header names that were understood, by field. */
  columns: Partial<Record<Field, string>>;
  /** The scale ratings were read on (null without a rating column). */
  ratingScale: RatingScale | null;
  /** Lines left out, and why. */
  skipped: { line: number; reason: "no-title" | "too-many" }[];
}

/** Reads a CSV export into rows memcard understands. `ratingScale` overrides the guess. */
export function readImportFile(
  text: string,
  options: { ratingScale?: RatingScale } = {},
): ImportFile {
  const [header, ...body] = parseCsvRecords(text);
  if (!header) throw new ImportFileError("empty");
  const at = detectColumns(header.cells);
  if (at.title === undefined) throw new ImportFileError("no-title");

  const cell = (row: string[], field: Field) => {
    const index = at[field];
    return index === undefined ? "" : (row[index] ?? "").trim();
  };
  const ratings = body.map((r) => cell(r.cells, "rating")).filter(Boolean);
  const ratingScale =
    at.rating === undefined ? null : (options.ratingScale ?? guessRatingScale(ratings));
  // A "Completed" column of yes/no answers says finished or not, not when.
  const finishedValues = body.map((r) => cell(r.cells, "finishedOn").toLowerCase());
  const finishedIsYesNo =
    finishedValues.some((v) => YES.has(v)) && finishedValues.every((v) => YES.has(v) || NO.has(v));

  const rows: ImportRow[] = [];
  const skipped: ImportFile["skipped"] = [];
  for (const { line, cells } of body) {
    const title = cell(cells, "title").replace(/\s+/g, " ").slice(0, 200);
    if (!title) {
      skipped.push({ line, reason: "no-title" });
      continue;
    }
    if (rows.length >= MAX_IMPORT_ROWS) {
      skipped.push({ line, reason: "too-many" });
      continue;
    }
    let status = readStatus(cell(cells, "status"));
    let startedOn = readDate(cell(cells, "startedOn"));
    let finishedOn: string | null = null;
    if (finishedIsYesNo) {
      const done = YES.has(cell(cells, "finishedOn").toLowerCase());
      // "No" says it isn't finished: being played if there's anything to show for it, else queued.
      if (!status)
        status = done
          ? "finished"
          : startedOn || cell(cells, "rating") || cell(cells, "review")
            ? "playing"
            : null;
    } else finishedOn = readDate(cell(cells, "finishedOn"));
    if (startedOn && finishedOn && startedOn > finishedOn) startedOn = null;
    rows.push({
      line,
      title,
      year: readYear(cell(cells, "year")),
      platform: cell(cells, "platform").slice(0, 100) || null,
      status,
      rating: ratingScale ? toRating(cell(cells, "rating"), ratingScale) : null,
      startedOn,
      finishedOn,
      review: cell(cells, "review").slice(0, 20_000) || null,
    });
  }

  const columns: ImportFile["columns"] = {};
  for (const [field, index] of Object.entries(at))
    columns[field as Field] = (header.cells[index] ?? "").trim();
  return { rows, columns, ratingScale, skipped };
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
