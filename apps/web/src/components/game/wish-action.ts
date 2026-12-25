"use server";

import { isCoreError, wishFor } from "@memcard/core";
import { getDb } from "@memcard/db";
import { refresh } from "next/cache";
import { coreErrorMessage } from "@/lib/actions";
import { requireViewer } from "@/lib/session";

/** Puts a game on the player's wishlist, or takes it off, from a list of games to come. */
export async function wishAction(gameId: string, wish: boolean) {
  const viewer = await requireViewer("/releases");
  try {
    await wishFor(getDb(), viewer.id, gameId, wish);
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
  // The page they're on, whichever it is. Nothing visitors see changes.
  refresh();
  return { ok: true };
}
