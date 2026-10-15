"use server";

import { isCoreError, setStatus } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireViewer } from "@/lib/session";

/** "Play it": the picked game moves to Playing, and the player lands on its page. */
export async function startPlayingAction(gameId: string, slug: string) {
  const viewer = await requireViewer("/next");
  if (!z.uuid().safeParse(gameId).success || !/^[a-z0-9-]+$/.test(slug)) return;
  try {
    await setStatus(getDb(), viewer.id, gameId, "playing");
  } catch (error) {
    if (isCoreError(error)) return;
    throw error;
  }
  revalidatePath(`/u/${viewer.handle}`, "layout");
  redirect(`/games/${slug}`);
}
