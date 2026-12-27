"use server";

import {
  dropPlayTimer,
  isCoreError,
  savePlayTimer,
  sharePlayTimer,
  startPlayTimer,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { coreErrorMessage, type FormState, formNumber, formString } from "@/lib/actions";
import { earnBadges } from "@/lib/badges";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { clearCopies } from "@/lib/visitor-copies";

/** Starts the clock on a game and opens its page. Returns only if it couldn't, with why. */
export async function startTimerAction(gameId: string) {
  const viewer = await requireViewer("/playing");
  try {
    await startPlayTimer(getDb(), viewer.id, gameId);
  } catch (error) {
    if (!isCoreError(error)) throw error;
    return { ok: false, message: coreErrorMessage(error) };
  }
  // The strip under the header shows on every page from now on.
  refresh();
  redirect("/playing");
}

export type SaveTimerState =
  | (NonNullable<FormState> & {
      /** The clock this is about, by when it started. */
      since: number;
      /** The session written down: where, and how long it was. */
      saved?: { saveId: string; minutes: number };
    })
  | null;

export async function saveTimerAction(
  _state: SaveTimerState,
  data: FormData,
): Promise<SaveTimerState> {
  const viewer = await requireViewer("/playing");
  const since = Number(formNumber(data, "since"));
  const minutes = (formNumber(data, "hours") ?? 0) * 60 + (formNumber(data, "minutes") ?? 0);
  try {
    const { saveId, started } = await savePlayTimer(getDb(), viewer.id, {
      minutes,
      note: formString(data, "note") ?? "",
      timeZone: formString(data, "timeZone"),
    });
    // A new playthrough counts on the game's page.
    if (started) clearCopies({ saveId });
    await earnBadges(viewer.id);
    refresh();
    return { ok: true, since, saved: { saveId, minutes } };
  } catch (error) {
    if (isCoreError(error))
      return { ok: false, since, message: coreErrorMessage(error), fields: error.fields };
    console.error(error);
    return { ok: false, since, message: t("errors.generic") };
  }
}

/** Stops the clock without writing anything down. */
export async function dropTimerAction() {
  const viewer = await requireViewer("/playing");
  await dropPlayTimer(getDb(), viewer.id);
  refresh();
}

/** Whether the people the player follows see what they're playing. */
export async function shareTimerAction(shared: boolean) {
  const viewer = await requireViewer("/playing");
  await sharePlayTimer(getDb(), viewer.id, shared === true);
}
