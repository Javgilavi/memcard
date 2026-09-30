"use server";

import { type LibraryStatus, logSave, setStatus } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, formString, saveFieldsFromForm, toFormState } from "@/lib/actions";
import { requireViewer } from "@/lib/session";

export async function setStatusAction(gameId: string, slug: string, data: FormData) {
  const viewer = await requireViewer(`/games/${slug}`);
  const status = (formString(data, "status") ?? null) as LibraryStatus | null;
  await setStatus(getDb(), viewer.id, gameId, status);
  revalidatePath(`/games/${slug}`);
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
  redirect(`/saves/${saveId}`);
}
