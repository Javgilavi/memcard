"use server";

import {
  type ConfirmedImportRow,
  ImportFileError,
  impliedStatus,
  importRows,
  isCoreError,
  MAX_IMPORT_BYTES,
  matchImportRows,
  ownedGameIds,
  readImportFile,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import type { ImportPreview, ImportPreviewState } from "./types";

/** Reads an uploaded CSV and finds its games; nothing is written yet. */
export async function previewImportAction(
  _state: ImportPreviewState,
  data: FormData,
): Promise<ImportPreviewState> {
  const viewer = await requireViewer("/settings/import");
  const file = data.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: t("import.noFile") };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, message: t("import.tooBig") };

  let parsed: ReturnType<typeof readImportFile>;
  try {
    parsed = readImportFile(await file.text());
  } catch (error) {
    if (error instanceof ImportFileError) return { ok: false, message: error.message };
    throw error;
  }
  const db = getDb();
  const matches = await matchImportRows(db, parsed.rows);
  const owned = await ownedGameIds(
    db,
    viewer.id,
    matches.flatMap((m) => (m ? [m.game.id] : [])),
  );
  const preview: ImportPreview = {
    fileName: file.name.slice(0, 120),
    columns: parsed.columns,
    skipped: parsed.skipped.length,
    rows: parsed.rows.map((row, i) => {
      const match = matches[i];
      return {
        line: row.line,
        title: row.title,
        platform: row.platform,
        status: impliedStatus(row),
        rating: row.rating,
        startedOn: row.startedOn,
        finishedOn: row.finishedOn,
        review: row.review,
        match: match
          ? {
              id: match.game.id,
              title: match.game.title,
              slug: match.game.slug,
              year: match.game.firstReleasedOn?.slice(0, 4) ?? null,
              exact: match.exact,
              owned: owned.has(match.game.id),
            }
          : null,
      };
    }),
  };
  return { ok: true, preview };
}

/** Writes the rows the player kept ticked. */
export async function importAction(rows: ConfirmedImportRow[]) {
  const viewer = await requireViewer("/settings/import");
  try {
    const result = await importRows(getDb(), viewer.id, rows);
    revalidatePath(`/u/${viewer.handle}`, "layout");
    return { ok: true as const, result };
  } catch (error) {
    if (isCoreError(error)) return { ok: false as const, message: t("import.failed") };
    throw error;
  }
}
