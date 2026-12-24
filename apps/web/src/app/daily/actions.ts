"use server";

import { isCoreError, isValidDay, submitDailyGuess } from "@memcard/core";
import { getDb } from "@memcard/db";
import { dailyProgress } from "@memcard/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { dailyAvailable } from "@/lib/daily-availability";
import { DAILY_HIDDEN_COOKIE, DAILY_HIDDEN_SECONDS } from "@/lib/daily-banner";
import { requireViewer } from "@/lib/session";
import { selectedDailyDay } from "./day";

export async function submitDailyGuessAction(day: string, guess: string) {
  if (!dailyAvailable())
    return { ok: false as const, error: "Daily puzzles are unavailable in previews." };
  const viewer = await requireViewer("/daily");
  if (day !== selectedDailyDay(day))
    return { ok: false as const, error: "This puzzle is no longer active." };
  try {
    const outcome = await submitDailyGuess(getDb(), viewer.id, day, guess);
    revalidatePath("/daily");
    return { ok: true as const, error: "", ...outcome };
  } catch (error) {
    if (isCoreError(error)) return { ok: false as const, error: error.message };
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

/**
 * Hides Home's daily banner until the next puzzle, for a click on its close button before the
 * page's script has loaded. After that, DailyBanner writes the same cookie in the browser.
 */
export async function hideDailyBannerAction(day: string) {
  if (!isValidDay(day)) return;
  (await cookies()).set(DAILY_HIDDEN_COOKIE, day, {
    path: "/",
    maxAge: DAILY_HIDDEN_SECONDS,
    sameSite: "lax",
  });
}
