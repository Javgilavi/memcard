"use server";

import {
  addToList,
  createList,
  deleteList,
  isCoreError,
  likeList,
  moveListItem,
  removeFromList,
  reportShelf,
  setListItemNote,
  unlikeList,
  updateList,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  coreErrorMessage,
  type FormState,
  formString,
  type ReportState,
  toFormState,
  toReportState,
} from "@/lib/actions";
import { pushNewsAfter } from "@/lib/push";
import { getViewer, requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { clearAllCopies, clearCopies } from "@/lib/visitor-copies";

function listFields(data: FormData) {
  return {
    title: formString(data, "title") ?? "",
    description: formString(data, "description") ?? "",
    ranked: data.get("ranked") === "on",
    isPrivate: data.get("private") === "on",
  };
}

/**
 * Every page under the player's lists (index, list, edit) shows the change, and so do the pages
 * visitors have copies of: everyone's shelves, the front page and, with `gameId`, that game's.
 */
function refresh(handle: string, gameId?: string | null) {
  revalidatePath(`/u/${handle}/shelves`, "layout");
  clearCopies(gameId ? { gameId } : undefined);
}

/** Expected refusals (a list that's gone, someone else's) change nothing; anything else is a bug. */
async function quietly(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    if (!isCoreError(error)) throw error;
  }
}

export async function createListAction(
  firstGameId: string | null,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer();
  let listId = "";
  const state = await toFormState(async () => {
    const list = await createList(getDb(), viewer.id, listFields(data), firstGameId ?? undefined);
    listId = list.id;
  });
  if (!state?.ok) return state;
  refresh(viewer.handle, firstGameId);
  redirect(`/u/${viewer.handle}/shelves/${listId}/edit`);
}

export async function updateListAction(
  listId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer();
  const state = await toFormState(() => updateList(getDb(), viewer.id, listId, listFields(data)));
  if (state?.ok) {
    refresh(viewer.handle);
    // Its old name is on the page of every game it holds, and it may be private from now on.
    clearAllCopies();
  }
  return state;
}

export async function deleteListAction(listId: string) {
  const viewer = await requireViewer();
  await quietly(async () => {
    await deleteList(getDb(), viewer.id, listId);
    clearAllCopies();
  });
  refresh(viewer.handle);
  redirect(`/u/${viewer.handle}/shelves`);
}

export async function addToListAction(listId: string, gameId: string) {
  const viewer = await requireViewer();
  await quietly(() => addToList(getDb(), viewer.id, listId, gameId));
  refresh(viewer.handle, gameId);
}

export async function removeFromListAction(listId: string, gameId: string) {
  const viewer = await requireViewer();
  await quietly(() => removeFromList(getDb(), viewer.id, listId, gameId));
  refresh(viewer.handle, gameId);
}

export async function moveListItemAction(listId: string, gameId: string, to: number) {
  const viewer = await requireViewer();
  await quietly(() => moveListItem(getDb(), viewer.id, listId, gameId, to));
  refresh(viewer.handle);
}

export async function setNoteAction(
  listId: string,
  gameId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer();
  const state = await toFormState(() =>
    setListItemNote(getDb(), viewer.id, listId, gameId, formString(data, "note") ?? ""),
  );
  if (state?.ok) refresh(viewer.handle);
  return state;
}

/** From a game's page: puts the game on one of the viewer's lists, or takes it off. */
export async function toggleGameInListAction(
  listId: string,
  gameId: string,
  slug: string,
  add: boolean,
) {
  const viewer = await requireViewer(`/games/${slug}`);
  await quietly(() =>
    add
      ? addToList(getDb(), viewer.id, listId, gameId)
      : removeFromList(getDb(), viewer.id, listId, gameId),
  );
  refresh(viewer.handle, gameId);
  revalidatePath(`/games/${slug}`);
}

/** Likes or unlikes a shelf. The button shows the change at once, so nothing is re-rendered. */
export async function setShelfLikedAction(listId: string, liked: boolean) {
  const viewer = await getViewer();
  // Server actions are public endpoints: check what arrives, not what the button sends.
  if (!viewer || !socialAvailable() || typeof liked !== "boolean") return { ok: false };
  try {
    await (liked ? likeList : unlikeList)(getDb(), viewer.id, String(listId));
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
  if (liked) pushNewsAfter();
  clearCopies();
  return { ok: true };
}

export async function reportShelfAction(
  listId: string,
  handle: string,
  _state: ReportState,
  data: FormData,
): Promise<ReportState> {
  const viewer = await requireViewer(`/u/${handle}/shelves/${listId}`);
  if (!socialAvailable()) return { ok: false };
  return toReportState(data, (report) => reportShelf(getDb(), viewer.id, listId, report));
}
