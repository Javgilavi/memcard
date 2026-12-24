"use server";

import {
  answerAppeal,
  moderateCommentReport,
  moderateCommunityReport,
  moderateContentReport,
  suspendUser,
  undoDecision,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { type DraftState, type FormState, formString, toFormState } from "@/lib/actions";
import { communityAvailable } from "@/lib/community-availability";
import { deleteStoredAvatar } from "@/lib/media";
import { requireViewer } from "@/lib/session";
import { clearAllCopies } from "@/lib/visitor-copies";

const PAGE = "/community/moderation";

/** Whoever acts. Core checks that they're a moderator. */
async function moderator() {
  if (!communityAvailable()) notFound();
  return requireViewer(PAGE);
}

/** The moderation page and players' records. */
const showChange = () => revalidatePath(PAGE, "layout");

export async function moderateReportAction(reportId: string, data: FormData) {
  const viewer = await moderator();
  const action = formString(data, "decision");
  if (action !== "dismiss" && action !== "hide" && action !== "lock") notFound();
  await moderateCommunityReport(getDb(), viewer.id, reportId, action);
  if (action !== "dismiss") clearAllCopies();
  showChange();
}

export async function moderateCommentReportAction(reportId: string, data: FormData) {
  const viewer = await moderator();
  const action = formString(data, "decision");
  if (action !== "dismiss" && action !== "hide") notFound();
  await moderateCommentReport(getDb(), viewer.id, reportId, action);
  if (action === "hide") clearAllCopies();
  showChange();
}

export async function moderateContentReportAction(reportId: string, data: FormData) {
  const viewer = await moderator();
  const action = formString(data, "decision");
  if (action !== "dismiss" && action !== "hide") notFound();
  const { removedImage, ownerId } = await moderateContentReport(
    getDb(),
    viewer.id,
    reportId,
    action,
  );
  // A reset profile's uploaded picture would stay reachable at its address otherwise.
  if (ownerId) await deleteStoredAvatar(ownerId, removedImage);
  if (action === "hide") clearAllCopies();
  revalidatePath("/", "layout");
}

export async function answerAppealAction(
  noticeId: string,
  _state: DraftState,
  data: FormData,
): Promise<DraftState> {
  const viewer = await moderator();
  const decision = formString(data, "decision");
  if (decision !== "keep" && decision !== "undo") notFound();
  const answer = formString(data, "answer") ?? "";
  const state = await toFormState(() =>
    answerAppeal(getDb(), viewer.id, noticeId, { decision, answer }),
  );
  if (!state?.ok) return { ok: false, ...state, draft: answer };
  // What was hidden shows again.
  if (decision === "undo") clearAllCopies();
  showChange();
  return state;
}

/** Takes a decision back, or lifts a suspension. */
export async function undoDecisionAction(noticeId: string): Promise<FormState> {
  const viewer = await moderator();
  const state = await toFormState(() => undoDecision(getDb(), viewer.id, noticeId));
  if (state?.ok) {
    clearAllCopies();
    showChange();
  }
  return state;
}

export async function suspendAction(
  userId: string,
  _state: DraftState,
  data: FormData,
): Promise<DraftState> {
  const viewer = await moderator();
  const days = formString(data, "days");
  const note = formString(data, "note") ?? "";
  const state = await toFormState(() =>
    suspendUser(getDb(), viewer.id, userId, {
      reason: formString(data, "reason"),
      days: days === "open" ? null : Number(days),
      note,
    }),
  );
  if (!state?.ok) return { ok: false, ...state, draft: note };
  showChange();
  return state;
}
