"use server";

import { hideSuggestion, setStatus, showSuggestionAgain } from "@memcard/core";
import { getDb } from "@memcard/db";
import { z } from "zod";
import { type FormState, toFormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";

/** Runs one of the answers below. The list isn't made again, so it doesn't move while it's read. */
async function answer(gameId: string, run: (userId: string) => Promise<unknown>) {
  const viewer = await requireViewer("/for-you");
  if (!z.uuid().safeParse(gameId).success) return { ok: false, message: t("errors.generic") };
  return toFormState(() => run(viewer.id));
}

/** Puts a suggested game in the player's queue, or takes it out again. */
export async function queueSuggestionAction(gameId: string, queue: boolean): Promise<FormState> {
  return answer(gameId, (userId) => setStatus(getDb(), userId, gameId, queue ? "queued" : null));
}

/** "Not for me", or its undo. */
export async function hideSuggestionAction(gameId: string, hide: boolean): Promise<FormState> {
  return answer(gameId, (userId) =>
    hide ? hideSuggestion(getDb(), userId, gameId) : showSuggestionAgain(getDb(), userId, gameId),
  );
}
