"use server";

import { isCoreError, keepVisitorGuesses, submitDailyGuess } from "@memcard/core";
import { getDb } from "@memcard/db";
import { dailyProgress } from "@memcard/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { GuessOutcome } from "@/components/daily/daily-game";
import { dailyAvailable } from "@/lib/daily-availability";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { selectedDailyDay } from "./day";

export async function submitDailyGuessAction(day: string, guess: string): Promise<GuessOutcome> {
  if (!dailyAvailable()) {
    return { ok: false, error: "Daily puzzles are unavailable in previews.", over: false };
  }
  const viewer = await requireViewer("/daily");
  if (day !== selectedDailyDay(day)) return { ok: false, error: t("daily.over"), over: true };
  try {
    const outcome = await submitDailyGuess(getDb(), viewer.id, day, guess);
    revalidatePath("/daily");
    return { ok: true, ...outcome };
  } catch (error) {
    if (isCoreError(error)) return { ok: false, error: error.message, over: false };
    throw error;
  }
}

/** Gives the player the guesses this browser kept from before they signed in. */
export async function keepVisitorGuessesAction(day: string, guesses: string[]) {
  if (!dailyAvailable() || day !== selectedDailyDay(day)) return false;
  const viewer = await requireViewer("/daily");
  try {
    const kept = await keepVisitorGuesses(getDb(), viewer.id, day, guesses.map(String));
    if (kept) revalidatePath("/daily");
    return kept;
  } catch (error) {
    if (isCoreError(error)) return false;
    throw error;
  }
}

/** Local testing only. Never accepts a user ID from the browser. */
export async function resetDailyProgressAction() {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("Daily progress reset is only available in development.");
  }
  const viewer = await requireViewer("/daily");
  await getDb().delete(dailyProgress).where(eq(dailyProgress.userId, viewer.id));
  revalidatePath("/daily");
}
