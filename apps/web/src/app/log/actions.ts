"use server";

import { isCoreError, logPlaySession } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { coreErrorMessage, formNumber, formString } from "@/lib/actions";
import { earnBadges } from "@/lib/badges";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { clearCopies } from "@/lib/visitor-copies";

export type QuickLogState = {
  ok: boolean;
  message?: string;
  fields?: Record<string, string>;
  /** The save the session went to, to link to it. */
  saveId?: string;
} | null;

export async function quickLogAction(
  _state: QuickLogState,
  data: FormData,
): Promise<QuickLogState> {
  const viewer = await requireViewer("/log");
  const hours = formNumber(data, "hours");
  try {
    const { saveId, started } = await logPlaySession(getDb(), viewer.id, {
      gameId: formString(data, "gameId") ?? "",
      playedOn: formString(data, "playedOn") ?? "",
      minutes: hours === undefined ? null : Math.round(hours * 60),
      note: formString(data, "note") ?? "",
    });
    // A new playthrough counts on the game's page.
    if (started) clearCopies({ saveId });
    await earnBadges(viewer.id);
    revalidatePath("/log");
    revalidatePath(`/saves/${saveId}`);
    revalidatePath("/");
    return { ok: true, saveId };
  } catch (error) {
    if (isCoreError(error)) {
      return { ok: false, message: coreErrorMessage(error), fields: error.fields };
    }
    console.error(error);
    return { ok: false, message: t("errors.generic") };
  }
}
