"use server";

import { randomUUID } from "node:crypto";
import {
  type ConfirmedImportRow,
  decodeImportFile,
  getImportChoice,
  ImportFileError,
  impliedStatus,
  importRows,
  isCoreError,
  MAX_IMPORT_BYTES,
  matchImportRows,
  ownedGameIds,
  RATING_SCALES,
  type RatingScale,
  readImportFile,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { coreErrorMessage } from "@/lib/actions";
import { earnBadges } from "@/lib/badges";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { clearAllCopies } from "@/lib/visitor-copies";
import type { ImportPreview, ImportPreviewGame, ImportPreviewState } from "./types";

const FILE_ERRORS = {
  empty: "import.errorEmpty",
  "no-title": "import.errorNoTitle",
  "unclosed-quote": "import.errorUnclosedQuote",
} as const;

/** Reads an uploaded CSV and finds its games; nothing is written yet. */
export async function previewImportAction(
  _state: ImportPreviewState,
  data: FormData,
): Promise<ImportPreviewState> {
  const viewer = await requireViewer("/settings/import");
  const file = data.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: t("import.noFile") };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, message: t("import.tooBig") };
  const scale = Number(data.get("scale"));
  const ratingScale = RATING_SCALES.includes(scale as RatingScale)
    ? (scale as RatingScale)
    : undefined;

  let parsed: ReturnType<typeof readImportFile>;
  try {
    parsed = readImportFile(decodeImportFile(new Uint8Array(await file.arrayBuffer())), {
      ratingScale,
    });
  } catch (error) {
    if (error instanceof ImportFileError)
      return { ok: false, message: t(FILE_ERRORS[error.code], { line: error.line ?? 0 }) };
    throw error;
  }
  const db = getDb();
  const matches = await matchImportRows(db, parsed.rows);
  const owned = await ownedGameIds(
    db,
    viewer.id,
    matches.flatMap((m) => (m && m !== "not-searched" ? [m.game.id] : [])),
  );
  const preview: ImportPreview = {
    // A new id per upload, so the same file read again starts a fresh preview.
    id: randomUUID(),
    fileName: file.name.slice(0, 120),
    ratingScale: parsed.ratingScale,
    tooMany: parsed.skipped.filter((s) => s.reason === "too-many").length,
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
        notSearched: match === "not-searched",
        match:
          match && match !== "not-searched"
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

/** A game the player picked by hand for a row: checked, and whether they already have it. */
export async function chooseImportGameAction(
  gameId: string,
): Promise<{ ok: true; game: ImportPreviewGame } | { ok: false; message: string }> {
  const viewer = await requireViewer("/settings/import");
  try {
    const { game, owned } = await getImportChoice(getDb(), viewer.id, gameId);
    return {
      ok: true,
      game: {
        id: game.id,
        title: game.title,
        slug: game.slug,
        year: game.firstReleasedOn?.slice(0, 4) ?? null,
        owned,
      },
    };
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: t("import.pickFailed") };
    throw error;
  }
}

/** Writes the rows the player kept ticked. */
export async function importAction(rows: ConfirmedImportRow[]) {
  const viewer = await requireViewer("/settings/import");
  try {
    const result = await importRows(getDb(), viewer.id, rows);
    // Its reviews can be on hundreds of games' pages.
    clearAllCopies();
    await earnBadges(viewer.id);
    revalidatePath(`/u/${viewer.handle}`, "layout");
    return { ok: true as const, result };
  } catch (error) {
    if (isCoreError(error))
      return {
        ok: false as const,
        message:
          error.code === "rate_limited" || error.code === "unverified" || error.code === "suspended"
            ? coreErrorMessage(error)
            : t("import.failed"),
      };
    throw error;
  }
}
