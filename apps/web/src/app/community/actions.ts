"use server";

import {
  acceptCommunityReply,
  createCommunityReply,
  createCommunityThread,
  deleteCommunityReply,
  deleteCommunityThread,
  isRateLimited,
  markCommunityNotificationsRead,
  moderateCommentReport,
  moderateCommunityReport,
  moderateContentReport,
  reportCommunityContent,
  toggleCommunityBookmark,
  toggleCommunityFollow,
  toggleCommunityHelpful,
  updateCommunityReply,
  updateCommunityThread,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { type FormState, formString, toFormState } from "@/lib/actions";
import { communityAvailable } from "@/lib/community-availability";
import { deleteStoredAvatar } from "@/lib/media";
import { requireViewer } from "@/lib/session";
import { clearAllCopies, clearDiscussionCopies, clearReplyCopies } from "@/lib/visitor-copies";

function available() {
  if (!communityAvailable()) notFound();
}

function threadFields(data: FormData) {
  return {
    kind: formString(data, "kind"),
    topic: formString(data, "topic") ?? "general",
    title: formString(data, "title") ?? "",
    body: formString(data, "body") ?? "",
    hasSpoilers: data.get("hasSpoilers") === "on",
  };
}

/** Toggles over the hourly limit just don't change; the page shows what's true. */
function ignoreRateLimit(error: unknown) {
  if (!isRateLimited(error)) throw error;
}

export async function createThreadAction(_state: FormState, data: FormData): Promise<FormState> {
  available();
  const viewer = await requireViewer("/community/new");
  let id = "";
  const state = await toFormState(async () => {
    const thread = await createCommunityThread(getDb(), viewer.id, {
      ...threadFields(data),
      gameId: formString(data, "gameId"),
    });
    id = thread.id;
  });
  if (!state?.ok) return state;
  redirect(`/community/${id}`);
}

export async function updateThreadAction(
  id: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  available();
  const viewer = await requireViewer(`/community/${id}/edit`);
  const state = await toFormState(async () => {
    const { gameId } = await updateCommunityThread(getDb(), viewer.id, id, threadFields(data));
    await clearDiscussionCopies(gameId);
  });
  if (!state?.ok) return state;
  revalidatePath(`/community/${id}`);
  redirect(`/community/${id}`);
}

export async function deleteThreadAction(id: string) {
  available();
  const viewer = await requireViewer(`/community/${id}`);
  const { gameId } = await deleteCommunityThread(getDb(), viewer.id, id);
  await clearDiscussionCopies(gameId);
  revalidatePath("/community");
  redirect("/community");
}

export async function createReplyAction(
  threadId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  const state = await toFormState(() =>
    createCommunityReply(getDb(), viewer.id, threadId, {
      body: formString(data, "body") ?? "",
      hasSpoilers: data.get("hasSpoilers") === "on",
    }),
  );
  if (state?.ok) revalidatePath(`/community/${threadId}`);
  return state;
}

export async function updateReplyAction(
  replyId: string,
  threadId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  const state = await toFormState(() =>
    updateCommunityReply(getDb(), viewer.id, replyId, {
      body: formString(data, "body") ?? "",
      hasSpoilers: data.get("hasSpoilers") === "on",
    }),
  );
  if (state?.ok) {
    clearReplyCopies();
    revalidatePath(`/community/${threadId}`);
  }
  return state;
}

export async function deleteReplyAction(threadId: string, replyId: string) {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  await deleteCommunityReply(getDb(), viewer.id, replyId);
  clearReplyCopies();
  revalidatePath(`/community/${threadId}`);
}

export async function toggleFollowAction(threadId: string) {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  await toggleCommunityFollow(getDb(), viewer.id, threadId).catch(ignoreRateLimit);
  revalidatePath(`/community/${threadId}`);
}

export async function toggleBookmarkAction(threadId: string) {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  await toggleCommunityBookmark(getDb(), viewer.id, threadId).catch(ignoreRateLimit);
  revalidatePath(`/community/${threadId}`);
}

export async function toggleHelpfulAction(threadId: string) {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  await toggleCommunityHelpful(getDb(), viewer.id, threadId).catch(ignoreRateLimit);
  revalidatePath(`/community/${threadId}`);
}

export async function acceptReplyAction(threadId: string, replyId: string) {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  await acceptCommunityReply(getDb(), viewer.id, threadId, replyId);
  revalidatePath(`/community/${threadId}`);
}

export async function reportContentAction(
  threadId: string,
  replyId: string | null,
  data: FormData,
) {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  try {
    await reportCommunityContent(getDb(), viewer.id, threadId, replyId, formString(data, "reason"));
  } catch (error) {
    if (!isRateLimited(error)) throw error;
    redirect(`/community/${threadId}?reported=limited`);
  }
  redirect(`/community/${threadId}?reported=1`);
}

export async function markNotificationsReadAction() {
  available();
  const viewer = await requireViewer("/community/notifications");
  await markCommunityNotificationsRead(getDb(), viewer.id);
  revalidatePath("/community/notifications");
}

export async function moderateReportAction(reportId: string, data: FormData) {
  available();
  const viewer = await requireViewer("/community/moderation");
  const action = formString(data, "decision");
  if (action !== "dismiss" && action !== "hide" && action !== "lock") notFound();
  await moderateCommunityReport(getDb(), viewer.id, reportId, action);
  if (action !== "dismiss") clearAllCopies();
  revalidatePath("/community/moderation");
}

export async function moderateCommentReportAction(reportId: string, data: FormData) {
  available();
  const viewer = await requireViewer("/community/moderation");
  const action = formString(data, "decision");
  if (action !== "dismiss" && action !== "hide") notFound();
  await moderateCommentReport(getDb(), viewer.id, reportId, action);
  revalidatePath("/community/moderation");
}

export async function moderateContentReportAction(reportId: string, data: FormData) {
  available();
  const viewer = await requireViewer("/community/moderation");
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
