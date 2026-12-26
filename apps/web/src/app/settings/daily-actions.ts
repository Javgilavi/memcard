"use server";

import { isCoreError, moveDailyReminder, setDailyReminder, stopDailyReminder } from "@memcard/core";
import { getDb } from "@memcard/db";
import { refresh } from "next/cache";
import { coreErrorMessage, type FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { dailyReminderAvailable } from "@/lib/push";
import { requireViewer } from "@/lib/session";

/** `timeZone` is the browser's: a server action is a public endpoint, so it may be anything. */
export async function turnOnDailyReminderAction(timeZone: string): Promise<FormState> {
  const viewer = await requireViewer("/settings/notifications");
  if (!dailyReminderAvailable()) return { ok: false, message: t("errors.generic") };
  try {
    await setDailyReminder(getDb(), viewer.id, String(timeZone));
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
  refresh();
  return { ok: true };
}

export async function turnOffDailyReminderAction(): Promise<FormState> {
  const viewer = await requireViewer("/settings/notifications");
  if (dailyReminderAvailable()) await stopDailyReminder(getDb(), viewer.id);
  refresh();
  return { ok: true };
}

/** They play from another time zone now, so their evening is at another time. */
export async function moveDailyReminderAction(timeZone: string) {
  const viewer = await requireViewer("/daily");
  if (dailyReminderAvailable()) await moveDailyReminder(getDb(), viewer.id, String(timeZone));
}
