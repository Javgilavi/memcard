"use server";

import {
  blockUser,
  follow,
  isCoreError,
  reportProfile,
  unblockUser,
  unfollow,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { coreErrorMessage, type FormState, reportFromForm, toFormState } from "@/lib/actions";
import { pushNewsAfter } from "@/lib/push";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";

export async function setFollowingAction(targetId: string, handle: string, following: boolean) {
  const viewer = await requireViewer(`/u/${handle}`);
  try {
    const options = { notify: socialAvailable(), blocks: socialAvailable() };
    if (following) await follow(getDb(), viewer.id, targetId, options);
    else await unfollow(getDb(), viewer.id, targetId, options);
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
  if (following) pushNewsAfter();
  revalidatePath(`/u/${handle}`, "layout");
  return { ok: true };
}

export async function setBlockedAction(targetId: string, handle: string, blocked: boolean) {
  const viewer = await requireViewer(`/u/${handle}`);
  if (!socialAvailable() || typeof blocked !== "boolean") return { ok: false };
  try {
    if (blocked) await blockUser(getDb(), viewer.id, targetId);
    else await unblockUser(getDb(), viewer.id, targetId);
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
  // Follows between the two are gone, so both profiles' counts change.
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function reportProfileAction(
  profileId: string,
  handle: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer(`/u/${handle}`);
  if (!socialAvailable()) return { ok: false };
  return toFormState(() => reportProfile(getDb(), viewer.id, profileId, reportFromForm(data)));
}
