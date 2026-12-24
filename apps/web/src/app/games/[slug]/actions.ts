"use server";

import { isCoreError, type LibraryStatus, logSave, setStatus } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { coreErrorMessage, type FormState, saveFieldsFromForm, toFormState } from "@/lib/actions";
import { requireViewer } from "@/lib/session";
import { clearGameCopies } from "@/lib/visitor-copies";

export async function setStatusAction(gameId: string, slug: string, status: LibraryStatus | null) {
  const viewer = await requireViewer(`/games/${slug}`);
  try {
    await setStatus(getDb(), viewer.id, gameId, status);
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
  revalidatePath(`/games/${slug}`);
  return { ok: true };
}

export async function logSaveAction(
  gameId: string,
  _state: FormState,
  data: FormData,
): Promise<FormState> {
  const viewer = await requireViewer();
  let saveId = "";
  const state = await toFormState(async () => {
    const save = await logSave(getDb(), viewer.id, { gameId, ...saveFieldsFromForm(data) });
    saveId = save.id;
  });
  if (!state?.ok) return state;
  await clearGameCopies(gameId);
  redirect(`/saves/${saveId}`);
}
