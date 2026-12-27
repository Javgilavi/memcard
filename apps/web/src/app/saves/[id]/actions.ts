"use server";

import {
  addSession,
  deleteSave,
  deleteSession,
  isCoreError,
  likeReview,
  listWhoCanBeNamed,
  type PersonBrief,
  reportReview,
  setSessionNote,
  takeNameOff,
  unlikeReview,
  updateSave,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  coreErrorMessage,
  type FormState,
  formNumber,
  formString,
  reportFromForm,
  saveFieldsFromForm,
  toFormState,
} from "@/lib/actions";
import { earnBadges } from "@/lib/badges";
import { tellDiscordAfter } from "@/lib/discord";
import { t } from "@/lib/i18n";
import { pushNewsAfter } from "@/lib/push";
import { getViewer, requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { clearCopies, clearReviewCopies } from "@/lib/visitor-copies";

export async function updateSaveAction(
  saveId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer(`/saves/${saveId}/edit`);
  const state = await toFormState(async () => {
    const fields = saveFieldsFromForm(data);
    const save = await updateSave(getDb(), viewer.id, saveId, fields);
    clearReviewCopies(save);
    tellDiscordAfter(viewer.id, save.news);
    if (fields.playedWith?.length) pushNewsAfter();
  });
  if (!state?.ok) return state;
  await earnBadges(viewer.id);
  redirect(`/saves/${saveId}`);
}

/** Who the player can say they played a game with, for the form that logs it. */
export async function loadPlayedWithAction(gameId: string): Promise<PersonBrief[]> {
  const viewer = await requireViewer();
  if (!socialAvailable() || !z.uuid().safeParse(gameId).success) return [];
  return listWhoCanBeNamed(getDb(), viewer.id, gameId);
}

/** Takes the player's name off someone else's save. */
export async function takeNameOffAction(saveId: string) {
  const viewer = await requireViewer();
  if (!z.uuid().safeParse(saveId).success) return { ok: false, message: t("errors.generic") };
  try {
    await takeNameOff(getDb(), viewer.id, saveId);
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
  revalidatePath(`/saves/${saveId}`);
  return { ok: true };
}

export async function deleteSaveAction(saveId: string) {
  const viewer = await requireViewer();
  clearReviewCopies(await deleteSave(getDb(), viewer.id, saveId));
  redirect(`/u/${viewer.handle}/diary`);
}

export async function addSessionAction(
  saveId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer(`/saves/${saveId}`);
  const hours = formNumber(data, "hours");
  const state = await toFormState(() =>
    addSession(getDb(), viewer.id, saveId, {
      playedOn: formString(data, "playedOn") ?? "",
      minutes: hours === undefined ? null : Math.round(hours * 60),
      note: formString(data, "note") ?? "",
    }),
  );
  if (state?.ok) await earnBadges(viewer.id);
  revalidatePath(`/saves/${saveId}`);
  return state;
}

export async function setSessionNoteAction(
  sessionId: string,
  saveId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer(`/saves/${saveId}`);
  if (!z.uuid().safeParse(sessionId).success) return { ok: false, message: t("errors.generic") };
  const state = await toFormState(() =>
    setSessionNote(getDb(), viewer.id, sessionId, formString(data, "note") ?? ""),
  );
  if (state?.ok) revalidatePath(`/saves/${saveId}`);
  return state;
}

export async function deleteSessionAction(sessionId: string, saveId: string) {
  const viewer = await requireViewer();
  await deleteSession(getDb(), viewer.id, sessionId);
  revalidatePath(`/saves/${saveId}`);
}

/** Likes or unlikes a review. The button shows the change at once, so nothing is re-rendered. */
export async function setReviewLikedAction(saveId: string, liked: boolean) {
  const viewer = await getViewer();
  if (!viewer || !socialAvailable()) return { ok: false };
  // Server actions are public endpoints: check what arrives, not what the button sends.
  if (!z.uuid().safeParse(saveId).success || typeof liked !== "boolean") return { ok: false };
  try {
    if (liked) await likeReview(getDb(), viewer.id, saveId);
    else await unlikeReview(getDb(), viewer.id, saveId);
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
  if (liked) pushNewsAfter();
  clearCopies({ saveId });
  return { ok: true };
}

export async function reportReviewAction(
  saveId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer(`/saves/${saveId}`);
  if (!socialAvailable()) return { ok: false };
  return toFormState(() => reportReview(getDb(), viewer.id, saveId, reportFromForm(data)));
}
