"use server";

import { follow, isCoreError, unfollow } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";

export async function setFollowingAction(targetId: string, handle: string, following: boolean) {
  const viewer = await requireViewer(`/u/${handle}`);
  try {
    const options = { notify: socialAvailable() };
    if (following) await follow(getDb(), viewer.id, targetId, options);
    else await unfollow(getDb(), viewer.id, targetId, options);
  } catch (error) {
    if (isCoreError(error)) return { ok: false };
    throw error;
  }
  revalidatePath(`/u/${handle}`, "layout");
  return { ok: true };
}
