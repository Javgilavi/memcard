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
  fileName: string;
  columns: Record<string, string>;
  skipped: number;
  rows: ImportPreviewRow[];
}

export type ImportPreviewState =
  | { ok: true; preview: ImportPreview }
  | { ok: false; message: string }
  | null;
