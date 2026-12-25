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
import { pushNewsAfter } from "@/lib/push";
import { requireViewer } from "@/lib/session";
import { clearAllCopies } from "@/lib/visitor-copies";

const PAGE = "/community/moderation";

/** Whoever acts. Core checks that they're a moderator. */
async function moderator() {
  if (!communityAvailable()) notFound();
  return requireViewer(PAGE);
}

/** After a decision: whoever it's about hears, and the moderation page and players' records show it. */
function showChange() {
  pushNewsAfter();
  revalidatePath(PAGE, "layout");
}

type Decision = "dismiss" | "hide" | "lock";

/**
 * Decides about a report: `decide` tells core, with what the moderator writes to whoever wrote what
 * they hide. A failure keeps those words.
 */
async function decideReport<D extends Decision>(
  data: FormData,
  allowed: readonly D[],
  decide: (moderatorId: string, decision: D, note: string) => Promise<unknown>,
): Promise<DraftState> {
  const viewer = await moderator();
  const decision = allowed.find((one) => one === formString(data, "decision"));
  if (!decision) notFound();
  const note = formString(data, "note") ?? "";
  const state = await toFormState(() => decide(viewer.id, decision, note));
  if (!state?.ok) return { ok: false, ...state, draft: note };
  // What it changed is on pages visitors have copies of.
  if (decision !== "dismiss") clearAllCopies();
  showChange();
  return state;
}

export async function moderateReportAction(id: string, _state: DraftState, data: FormData) {
  return decideReport(data, ["dismiss", "hide", "lock"], (moderatorId, decision, note) =>
    moderateCommunityReport(getDb(), moderatorId, id, decision, note),
  );
}

export async function moderateCommentReportAction(id: string, _state: DraftState, data: FormData) {
  return decideReport(data, ["dismiss", "hide"], (moderatorId, decision, note) =>
    moderateCommentReport(getDb(), moderatorId, id, decision, note),
  );
}

export async function moderateContentReportAction(id: string, _state: DraftState, data: FormData) {
  let reset: Awaited<ReturnType<typeof moderateContentReport>> | undefined;
  const state = await decideReport(
    data,
    ["dismiss", "hide"],
    async (moderatorId, decision, note) => {
      reset = await moderateContentReport(getDb(), moderatorId, id, decision, note);
    },
  );
  // A reset profile's uploaded picture would stay reachable at its address otherwise.
  if (reset?.ownerId) await deleteStoredAvatar(reset.ownerId, reset.removedImage);
  revalidatePath("/", "layout");
  return state;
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
