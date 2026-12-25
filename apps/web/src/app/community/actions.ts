"use server";

import {
  acceptCommunityReply,
  createCommunityReply,
  createCommunityThread,
  deleteCommunityReply,
  deleteCommunityThread,
  isCoreError,
  isRateLimited,
  markCommunityNotificationsRead,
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
import {
  type FormState,
  formString,
  type ReportState,
  toFormState,
  toReportState,
} from "@/lib/actions";
import { communityAvailable } from "@/lib/community-availability";
import { pushNewsAfter } from "@/lib/push";
import { requireViewer } from "@/lib/session";
import { clearCopies } from "@/lib/visitor-copies";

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

/** Something in a discussion others can see changed: its own page, and every list it's in. */
function showChange(threadId: string) {
  clearCopies({ threadId });
  revalidatePath(`/community/${threadId}`);
}

/** Toggles over the hourly limit or by a suspended player just don't change; the page shows what's true. */
function ignoreRefusal(error: unknown) {
  if (!isRateLimited(error) && !(isCoreError(error) && error.code === "suspended")) throw error;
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
    clearCopies({ threadId: id });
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
    clearCopies(await updateCommunityThread(getDb(), viewer.id, id, threadFields(data)));
  });
  if (!state?.ok) return state;
  revalidatePath(`/community/${id}`);
  redirect(`/community/${id}`);
}

export async function deleteThreadAction(id: string) {
  available();
  const viewer = await requireViewer(`/community/${id}`);
  clearCopies(await deleteCommunityThread(getDb(), viewer.id, id));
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
  if (state?.ok) {
    pushNewsAfter();
    showChange(threadId);
  }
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
  if (state?.ok) showChange(threadId);
  return state;
}

export async function deleteReplyAction(threadId: string, replyId: string) {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  await deleteCommunityReply(getDb(), viewer.id, replyId);
  showChange(threadId);
}

export async function toggleFollowAction(threadId: string) {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  await toggleCommunityFollow(getDb(), viewer.id, threadId).catch(ignoreRefusal);
  revalidatePath(`/community/${threadId}`);
}

export async function toggleBookmarkAction(threadId: string) {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  await toggleCommunityBookmark(getDb(), viewer.id, threadId).catch(ignoreRefusal);
  revalidatePath(`/community/${threadId}`);
}

export async function toggleHelpfulAction(threadId: string) {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  await toggleCommunityHelpful(getDb(), viewer.id, threadId).catch(ignoreRefusal);
  showChange(threadId);
}

export async function acceptReplyAction(threadId: string, replyId: string) {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  await acceptCommunityReply(getDb(), viewer.id, threadId, replyId);
  pushNewsAfter();
  showChange(threadId);
}

export async function reportContentAction(
  threadId: string,
  replyId: string | null,
  _state: ReportState,
  data: FormData,
): Promise<ReportState> {
  available();
  const viewer = await requireViewer(`/community/${threadId}`);
  return toReportState(data, (report) =>
    reportCommunityContent(getDb(), viewer.id, threadId, replyId, report),
  );
}

export async function markNotificationsReadAction() {
  available();
  const viewer = await requireViewer("/community/notifications");
  await markCommunityNotificationsRead(getDb(), viewer.id);
  revalidatePath("/community/notifications");
}
