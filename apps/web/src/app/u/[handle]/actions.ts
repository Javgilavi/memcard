"use server";

import { follow, isCoreError, unfollow } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/session";

export async function setFollowingAction(targetId: string, handle: string, following: boolean) {
  const viewer = await requireViewer(`/u/${handle}`);
  try {
    if (following) await follow(getDb(), viewer.id, targetId);
    else await unfollow(getDb(), viewer.id, targetId);
  } catch (error) {
    if (isCoreError(error)) return { ok: false };
    throw error;
  }
  revalidatePath(`/u/${handle}`, "layout");
  return { ok: true };
}
