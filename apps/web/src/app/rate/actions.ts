"use server";

import { rateGame } from "@memcard/core";
import { getDb } from "@memcard/db";
import { type FormState, toFormState } from "@/lib/actions";
import { earnBadgesAfter } from "@/lib/badges";
import { requireViewer } from "@/lib/session";
import { clearReviewCopies } from "@/lib/visitor-copies";

/**
 * Rates one game of the deck (1–10), or takes its rating back. Nothing is revalidated on purpose:
 * that would send the whole page again after every tap, and the deck already knows.
 */
export async function rateGameAction(gameId: string, rating: number | null): Promise<FormState> {
  const viewer = await requireViewer("/rate");
  const state = await toFormState(() => rateGame(getDb(), viewer.id, gameId, rating));
  if (state?.ok) {
    clearReviewCopies({ gameId });
    earnBadgesAfter(viewer.id);
  }
  return state;
}
