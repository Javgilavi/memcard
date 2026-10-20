"use server";

import { getGamesByIds, isCoreError, setStatus } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { coreErrorMessage, type FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";

/** "Play it": the picked game moves to Playing, and the player lands on its page. */
export async function startPlayingAction(gameId: string, _state: FormState): Promise<FormState> {
  const viewer = await requireViewer("/next");
  if (!z.uuid().safeParse(gameId).success) return { ok: false, message: t("errors.generic") };
  const db = getDb();
  try {
    await setStatus(db, viewer.id, gameId, "playing");
  } catch (error) {
    if (isCoreError(error))
      return {
        ok: false,
        message: error.code === "rate_limited" ? coreErrorMessage(error) : t("picker.playFailed"),
      };
    throw error;
  }
  // The slug comes from the catalogue, not the browser.
  const [game] = await getGamesByIds(db, [gameId]);
  revalidatePath(`/u/${viewer.handle}`, "layout");
  redirect(game ? `/games/${game.slug}` : "/next");
}
