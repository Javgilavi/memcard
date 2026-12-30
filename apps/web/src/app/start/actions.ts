"use server";

import { type GameSummary, importRows, isConsole, listStarters } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { type FormState, toFormState } from "@/lib/actions";
import { earnBadges } from "@/lib/badges";
import { knownGames } from "@/lib/catalogue-cache";
import { requireViewer } from "@/lib/session";

/** How a game the player taps went (Finished, unless they say otherwise). */
export type PlayedAs = "finished" | "playing" | "dropped";

const isId = (id: unknown): id is string =>
  typeof id === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);

/** More games to choose from: half of them like the ones they've chosen, or all for one console. */
export async function moreStartersAction(
  chosen: string[],
  shown: string[],
  on?: string,
): Promise<GameSummary[]> {
  const viewer = await requireViewer("/start");
  const { known, findAlike } = knownGames();
  return listStarters(getDb(), viewer.id, {
    known,
    findAlike,
    chosen: chosen.filter(isId).slice(0, 500),
    shown: shown.filter(isId).slice(0, 2000),
    on: isConsole(on) ? on : undefined,
  });
}

/**
 * Puts the games they've played in their library, all at once. Like in an import, a game they had
 * already stays as it is, and none of it is this year's news.
 */
export async function savePlayedAction(
  played: { gameId: string; status: PlayedAs }[],
): Promise<FormState> {
  const viewer = await requireViewer("/start");
  const state = await toFormState(() => importRows(getDb(), viewer.id, played));
  if (state?.ok) {
    await earnBadges(viewer.id);
    revalidatePath(`/u/${viewer.handle}`, "layout");
  }
  return state;
}
