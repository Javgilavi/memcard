"use server";

import { removeYearGoal, setFinishDate, setYearGoal } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  type DraftState,
  type FormState,
  formNumber,
  formString,
  toFormState,
} from "@/lib/actions";
import { GOAL_HIDDEN_COOKIE, GOAL_HIDDEN_SECONDS } from "@/lib/goal-invite";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { clearReviewCopies } from "@/lib/visitor-copies";

const isYear = (year: unknown): year is number => z.int().safeParse(year).success;

/** Where a player's goals show: their own pages, and Home. */
function refresh() {
  revalidatePath("/u/[handle]", "layout");
  revalidatePath("/");
}

/** One tap on a suggestion ("preset"), or the number typed. */
export async function setGoalAction(
  year: number,
  _state: DraftState,
  data: FormData,
): Promise<DraftState> {
  const viewer = await requireViewer("/goals");
  if (!socialAvailable() || !isYear(year)) return { ok: false, message: t("errors.generic") };
  const target = formNumber(data, "preset") ?? formNumber(data, "target");
  const state = await toFormState(() => setYearGoal(getDb(), viewer.id, year, target));
  if (!state?.ok) return { ok: false, ...state, draft: formString(data, "target") };
  refresh();
  return state;
}

export async function removeGoalAction(year: number) {
  const viewer = await requireViewer("/goals");
  if (!socialAvailable() || !isYear(year)) return;
  await toFormState(() => removeYearGoal(getDb(), viewer.id, year));
  refresh();
}

/** Says when a game marked as finished was finished, so that it counts. */
export async function setFinishDateAction(
  gameId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer("/goals");
  if (!z.uuid().safeParse(gameId).success) return { ok: false, message: t("errors.generic") };
  const state = await toFormState(async () => {
    clearReviewCopies(
      await setFinishDate(getDb(), viewer.id, gameId, formString(data, "finishedOn")),
    );
  });
  if (state?.ok) refresh();
  return state;
}

/**
 * Hides Home's invitation to set a goal for that year, for a click before the page's script has
 * loaded. After that, GoalInvite writes the same cookie in the browser.
 */
export async function hideGoalInviteAction(year: number) {
  if (!isYear(year)) return;
  (await cookies()).set(GOAL_HIDDEN_COOKIE, String(year), {
    path: "/",
    maxAge: GOAL_HIDDEN_SECONDS,
    sameSite: "lax",
  });
}
