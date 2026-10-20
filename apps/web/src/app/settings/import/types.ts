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
  match:
    | (ImportPreviewGame & {
        /** False for a close match the player should check. */
        exact: boolean;
      })
    | null;
}

/** A game in the preview, found by matching or picked by hand. */
export interface ImportPreviewGame {
  id: string;
  title: string;
  slug: string;
  year: string | null;
  /** Already in the player's games: it will be left as it is. */
  owned: boolean;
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
