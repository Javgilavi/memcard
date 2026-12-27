"use server";

import { isCoreError, keepVisitorGuesses, submitDailyGuess, utcDay } from "@memcard/core";
import { getDb } from "@memcard/db";
import { dailyProgress } from "@memcard/db/schema";
import { eq } from "drizzle-orm";
import { refresh, revalidatePath } from "next/cache";
import type { GuessOutcome } from "@/components/daily/daily-game";
import { earnBadges } from "@/lib/badges";
import { dailyAvailable } from "@/lib/daily-availability";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { playableDay } from "./day";

/** A guess for today's puzzle or, from the page of an earlier one, for that one (`past`). */
export async function submitDailyGuessAction(
  day: string,
  guess: string,
  past = false,
): Promise<GuessOutcome> {
  if (!dailyAvailable()) {
    return { ok: false, error: "Daily puzzles are unavailable in previews.", over: false };
  }
  const viewer = await requireViewer("/daily");
  const now = new Date();
  if (!past && day !== utcDay(now)) return { ok: false, error: t("daily.over"), over: true };
  if (!playableDay(day)) return { ok: false, error: t("daily.past.notYet"), over: false };
  try {
    const outcome = await submitDailyGuess(getDb(), viewer.id, day, guess, now);
    if (outcome.finished && !past) await earnBadges(viewer.id);
    if (past) refresh();
    else revalidatePath("/daily");
    return { ok: true, ...outcome };
  } catch (error) {
    if (isCoreError(error)) return { ok: false, error: error.message, over: false };
    throw error;
  }
}

/** Puzzles that come along when a player signs in: more than anyone plays before they do. */
const MOST_KEPT = 100;

/** Gives the player what this browser kept from before they signed in. Says how many puzzles. */
export async function keepVisitorGuessesAction(kept: { day: string; guesses: string[] }[]) {
  if (!dailyAvailable()) return 0;
  const viewer = await requireViewer("/daily");
  const played = kept
    .slice(0, MOST_KEPT)
    .map(({ day, guesses }) => ({ day: String(day), guesses: guesses.map(String) }));
  const given = await keepVisitorGuesses(getDb(), viewer.id, played);
  if (given > 0) {
    await earnBadges(viewer.id);
    refresh();
  }
  return given;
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
