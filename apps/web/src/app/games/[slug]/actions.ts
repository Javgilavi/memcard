"use server";

import {
  hasWayToPlay,
  isCoreError,
  type LibraryStatus,
  type Listener,
  listListeners,
  logSave,
  type RecommendationReason,
  recommendGame,
  setStatus,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { coreErrorMessage, type FormState, saveFieldsFromForm, toFormState } from "@/lib/actions";
import { earnBadges } from "@/lib/badges";
import { tellDiscordAfter } from "@/lib/discord";
import { pushNewsAfter } from "@/lib/push";
import { requireViewer } from "@/lib/session";
import { clearCopies } from "@/lib/visitor-copies";

export async function setStatusAction(gameId: string, slug: string, status: LibraryStatus | null) {
  const viewer = await requireViewer(`/games/${slug}`);
  try {
    await setStatus(getDb(), viewer.id, gameId, status);
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
  if (status === "finished") await earnBadges(viewer.id);
  revalidatePath(`/games/${slug}`);
  return { ok: true };
}

export async function logSaveAction(
  gameId: string,
  slug: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer(`/games/${slug}`);
  let saveId = "";
  const state = await toFormState(async () => {
    const fields = saveFieldsFromForm(data);
    const save = await logSave(getDb(), viewer.id, { gameId, ...fields });
    saveId = save.id;
    tellDiscordAfter(viewer.id, save.news);
    if (fields.playedWith?.length) pushNewsAfter();
  });
  if (!state?.ok) return state;
  clearCopies({ gameId });
  await earnBadges(viewer.id);
  redirect(`/saves/${saveId}`);
}

/** For the dialog that recommends a game: who to, and whether playing it together can be a reason. */
export async function loadRecommendAction(
  gameId: string,
): Promise<{ people: Listener[]; withOthers: boolean }> {
  const viewer = await requireViewer();
  const people = await listListeners(getDb(), viewer.id, gameId);
  return { people, withOthers: people.length > 0 && (await hasWayToPlay(getDb(), gameId)) };
}

export async function recommendAction(
  gameId: string,
  to: string[],
  reason: RecommendationReason,
): Promise<{ ok: true; sent: string[] } | { ok: false; message: string }> {
  const viewer = await requireViewer();
  try {
    const sent = await recommendGame(getDb(), viewer.id, { gameId, to, reason });
    pushNewsAfter();
    return { ok: true, sent };
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
}
