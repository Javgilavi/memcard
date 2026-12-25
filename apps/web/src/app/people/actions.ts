"use server";

import { follow, isCoreError, unfollow } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { coreErrorMessage } from "@/lib/actions";
import { pushNewsAfter } from "@/lib/push";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";

/** Follow or unfollow from the People page; the home page's friend rows follow along. */
export async function followPersonAction(targetId: string, following: boolean) {
  const viewer = await requireViewer("/people");
  try {
    const options = { notify: socialAvailable(), blocks: socialAvailable() };
    if (following) await follow(getDb(), viewer.id, targetId, options);
    else await unfollow(getDb(), viewer.id, targetId, options);
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
  if (following) pushNewsAfter();
  revalidatePath("/people");
  revalidatePath("/");
  return { ok: true };
}
