"use server";

import { rateGame } from "@memcard/core";
import { getDb } from "@memcard/db";
import { type FormState, toFormState } from "@/lib/actions";
import { earnBadgesAfter } from "@/lib/badges";
import { requireViewer } from "@/lib/session";
import { clearReviewCopies } from "@/lib/visitor-copies";

/** Rates a game someone else rated, which says the player has played it too. */
export async function rateToCompareAction(gameId: string, rating: number): Promise<FormState> {
  const viewer = await requireViewer();
  const state = await toFormState(() =>
    rateGame(getDb(), viewer.id, gameId, rating, { played: true }),
  );
  if (state?.ok) {
    clearReviewCopies({ gameId });
    earnBadgesAfter(viewer.id);
  }
  return state;
}
