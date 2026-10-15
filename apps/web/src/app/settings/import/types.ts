import type { ImportStatus } from "@memcard/core";

export interface ImportPreviewRow {
  line: number;
  title: string;
  platform: string | null;
  status: ImportStatus;
  rating: number | null;
  startedOn: string | null;
  finishedOn: string | null;
  review: string | null;
  /** Past the limit of close-match searches per file: not looked for. */
  notSearched: boolean;
  match: {
    id: string;
    title: string;
    slug: string;
    year: string | null;
    /** False for a close match the player should check. */
    exact: boolean;
    /** Already in the player's games: it will be left as it is. */
    owned: boolean;
  } | null;
}

export interface ImportPreview {
  id: string;
  fileName: string;
  /** The scale ratings were read on, or null without a rating column. */
  ratingScale: 5 | 10 | 100 | null;
  /** Rows past the 2,000-game limit, left out. */
  tooMany: number;
  rows: ImportPreviewRow[];
}

export type ImportPreviewState =
  | { ok: true; preview: ImportPreview }
  | { ok: false; message: string }
  | null;
