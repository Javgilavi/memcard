"use server";

import {
  addComment,
  addSession,
  deleteComment,
  deleteSave,
  deleteSession,
  editComment,
  isCoreError,
  likeReview,
  reportComment,
  reportReview,
  setSessionNote,
  unlikeReview,
  updateSave,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  coreErrorMessage,
  type DraftState,
  type FormState,
  formNumber,
  formString,
  saveFieldsFromForm,
  toFormState,
} from "@/lib/actions";
import { t } from "@/lib/i18n";
import { getViewer, requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { clearReviewCopies } from "@/lib/visitor-copies";

export async function updateSaveAction(
  saveId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer();
  const state = await toFormState(async () => {
    const { gameId } = await updateSave(getDb(), viewer.id, saveId, saveFieldsFromForm(data));
    await clearReviewCopies(gameId);
  });
  if (!state?.ok) return state;
  redirect(`/saves/${saveId}`);
}

export async function deleteSaveAction(saveId: string) {
  const viewer = await requireViewer();
  const { gameId } = await deleteSave(getDb(), viewer.id, saveId);
  await clearReviewCopies(gameId);
  redirect(`/u/${viewer.handle}/diary`);
}

export async function addSessionAction(
  saveId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer();
  const hours = formNumber(data, "hours");
  const state = await toFormState(() =>
    addSession(getDb(), viewer.id, saveId, {
      playedOn: formString(data, "playedOn") ?? "",
      minutes: hours === undefined ? null : Math.round(hours * 60),
      note: formString(data, "note") ?? "",
    }),
  );
  revalidatePath(`/saves/${saveId}`);
  return state;
}

export async function setSessionNoteAction(
  sessionId: string,
  saveId: string,
  _state: DraftState,
  data: FormData,
): Promise<DraftState> {
  const viewer = await requireViewer();
  if (!z.uuid().safeParse(sessionId).success) return { ok: false, message: t("errors.generic") };
  const note = formString(data, "note") ?? "";
  const state = await toFormState(() => setSessionNote(getDb(), viewer.id, sessionId, note));
  if (!state?.ok) return { ok: false, ...state, draft: note };
  revalidatePath(`/saves/${saveId}`);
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
  return { ok: true };
}

/** What a comment form gets back: on failure, the draft too, so nothing typed is lost. */
export type CommentFormState =
  | (NonNullable<FormState> & { draft?: string; draftSpoilers?: boolean })
  | null;

function commentFields(data: FormData) {
  return {
    body: formString(data, "body") ?? "",
    hasSpoilers: data.get("hasSpoilers") === "on",
  };
}

export async function addCommentAction(
  saveId: string,
  _state: CommentFormState,
  data: FormData,
): Promise<CommentFormState> {
  const viewer = await requireViewer(`/saves/${saveId}`);
  if (!socialAvailable()) return { ok: false };
  const input = commentFields(data);
  const state = await toFormState(() => addComment(getDb(), viewer.id, saveId, input));
  if (state?.ok) revalidatePath(`/saves/${saveId}`);
  return state?.ok
    ? state
    : { ok: false, ...state, draft: input.body, draftSpoilers: input.hasSpoilers };
}

export async function editCommentAction(
  commentId: string,
  saveId: string,
  _state: CommentFormState,
  data: FormData,
): Promise<CommentFormState> {
  const viewer = await requireViewer(`/saves/${saveId}`);
  if (!socialAvailable()) return { ok: false };
  const input = commentFields(data);
  const state = await toFormState(() => editComment(getDb(), viewer.id, commentId, input));
  if (state?.ok) revalidatePath(`/saves/${saveId}`);
  return state?.ok
    ? state
    : { ok: false, ...state, draft: input.body, draftSpoilers: input.hasSpoilers };
}

export async function deleteCommentAction(commentId: string, saveId: string) {
  const viewer = await requireViewer(`/saves/${saveId}`);
  if (!socialAvailable()) return;
  try {
    await deleteComment(getDb(), viewer.id, commentId);
  } catch (error) {
    if (!isCoreError(error)) throw error;
  }
  revalidatePath(`/saves/${saveId}`);
}

export async function reportCommentAction(
  commentId: string,
  saveId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer(`/saves/${saveId}`);
  if (!socialAvailable()) return { ok: false };
  return toFormState(() =>
    reportComment(getDb(), viewer.id, commentId, formString(data, "reason")),
  );
}

export async function reportReviewAction(
  saveId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer(`/saves/${saveId}`);
  if (!socialAvailable()) return { ok: false };
  return toFormState(() => reportReview(getDb(), viewer.id, saveId, formString(data, "reason")));
}
