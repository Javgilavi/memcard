"use server";

import { keepTicked } from "@memcard/core";
import { getDb } from "@memcard/db";
import { refresh } from "next/cache";
import { toFormState } from "@/lib/actions";
import { earnBadges } from "@/lib/badges";
import { requireViewer } from "@/lib/session";

/** Puts the games they ticked in their library. Says how many weren't there yet. */
export async function keepTickedAction(gameIds: string[]) {
  const viewer = await requireViewer("/checklists");
  let added = 0;
  const state = await toFormState(async () => {
    added = (await keepTicked(getDb(), viewer.id, gameIds)).saved;
  });
  if (!state?.ok) return { ok: false as const, message: state?.message };
  if (added > 0) {
    await earnBadges(viewer.id);
    refresh();
  }
  return { ok: true as const, added };
}
