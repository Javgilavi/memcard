"use server";

import { appealDecision, markInboxRead } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";
import { type DraftState, formString, toFormState } from "@/lib/actions";
import { getViewer, requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";

const ids = z.array(z.uuid()).max(100).optional();
const shownSchema = z.object({ own: ids, community: ids, notices: ids, answers: ids });

/** Marks the notifications the inbox showed as read (only the viewer's own). */
export async function markInboxReadAction(shown: z.input<typeof shownSchema>) {
  const viewer = await getViewer();
  const parsed = shownSchema.safeParse(shown);
  if (!viewer || !socialAvailable() || !parsed.success) return;
  await markInboxRead(getDb(), viewer.id, parsed.data);
}

/** Asks the moderators for another look at a decision about the player. */
export async function appealAction(
  noticeId: string,
  _state: DraftState,
  data: FormData,
): Promise<DraftState> {
  if (!socialAvailable()) notFound();
  const viewer = await requireViewer(`/notifications/${noticeId}`);
  const appeal = formString(data, "appeal") ?? "";
  const state = await toFormState(() => appealDecision(getDb(), viewer.id, noticeId, { appeal }));
  if (!state?.ok) return { ok: false, ...state, draft: appeal };
  revalidatePath(`/notifications/${noticeId}`);
  return state;
}
