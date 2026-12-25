"use server";

import {
  addComment,
  type CommentSubject,
  deleteComment,
  editComment,
  isCoreError,
  reportComment,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  type FormState,
  formString,
  type ReportState,
  toFormState,
  toReportState,
} from "@/lib/actions";
import { pushNewsAfter } from "@/lib/push";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { clearCopies } from "@/lib/visitor-copies";

/** What comments are under, and so the page they're on: a review, or a shelf (with its owner's handle). */
export type CommentPlace = { saveId: string } | { listId: string; handle: string };

/** What a comment form gets back: on failure, the draft too, so nothing typed is lost. */
export type CommentFormState =
  | (NonNullable<FormState> & { draft?: string; draftSpoilers?: boolean })
  | null;

const placeSchema = z.union([
  z.strictObject({ saveId: z.uuid() }),
  z.strictObject({ listId: z.uuid(), handle: z.string().min(1).max(100) }),
]);

/** Server actions are public endpoints: the place is checked, not just trusted. */
function readPlace(raw: CommentPlace): { subject: CommentSubject; path: string } | null {
  const place = placeSchema.safeParse(raw);
  if (!place.success || !socialAvailable()) return null;
  if ("saveId" in place.data) return { subject: place.data, path: `/saves/${place.data.saveId}` };
  const { listId, handle } = place.data;
  return { subject: { listId }, path: `/u/${encodeURIComponent(handle)}/shelves/${listId}` };
}

/** Game pages say how many comments a review has, and shelves' cards how many a shelf has. */
const countChanged = (subject: CommentSubject) =>
  clearCopies("saveId" in subject ? subject : undefined);

function commentFields(data: FormData) {
  return {
    body: formString(data, "body") ?? "",
    hasSpoilers: data.get("hasSpoilers") === "on",
  };
}

/** Runs a write; on success the page shows it, on failure the form keeps the draft. */
async function write(
  path: string,
  input: ReturnType<typeof commentFields>,
  run: () => Promise<unknown>,
): Promise<CommentFormState> {
  const state = await toFormState(run);
  if (state?.ok) {
    revalidatePath(path);
    return state;
  }
  return { ok: false, ...state, draft: input.body, draftSpoilers: input.hasSpoilers };
}

export async function addCommentAction(
  rawPlace: CommentPlace,
  _state: CommentFormState,
  data: FormData,
): Promise<CommentFormState> {
  const place = readPlace(rawPlace);
  if (!place) return { ok: false };
  const viewer = await requireViewer(place.path);
  const input = commentFields(data);
  return write(place.path, input, async () => {
    await addComment(getDb(), viewer.id, place.subject, input);
    pushNewsAfter();
    countChanged(place.subject);
  });
}

export async function editCommentAction(
  commentId: string,
  rawPlace: CommentPlace,
  _state: CommentFormState,
  data: FormData,
): Promise<CommentFormState> {
  const place = readPlace(rawPlace);
  if (!place) return { ok: false };
  const viewer = await requireViewer(place.path);
  const input = commentFields(data);
  return write(place.path, input, () => editComment(getDb(), viewer.id, commentId, input));
}

export async function deleteCommentAction(commentId: string, rawPlace: CommentPlace) {
  const place = readPlace(rawPlace);
  if (!place) return;
  const viewer = await requireViewer(place.path);
  try {
    await deleteComment(getDb(), viewer.id, commentId);
    countChanged(place.subject);
  } catch (error) {
    if (!isCoreError(error)) throw error;
  }
  revalidatePath(place.path);
}

export async function reportCommentAction(
  commentId: string,
  rawPlace: CommentPlace,
  _state: ReportState,
  data: FormData,
): Promise<ReportState> {
  const place = readPlace(rawPlace);
  if (!place) return { ok: false };
  const viewer = await requireViewer(place.path);
  return toReportState(data, (report) => reportComment(getDb(), viewer.id, commentId, report));
}
