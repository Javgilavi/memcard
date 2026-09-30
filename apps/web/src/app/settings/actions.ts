"use server";

import { setSlots, updateProfile } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { type FormState, formString, toFormState } from "@/lib/actions";
import { requireViewer } from "@/lib/session";

export async function updateProfileAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  const state = await toFormState(() =>
    updateProfile(getDb(), viewer.id, {
      name: formString(data, "name") ?? "",
      handle: formString(data, "handle") ?? "",
      bio: formString(data, "bio") ?? "",
    }),
  );
  revalidatePath("/", "layout");
  return state;
}

export async function setSlotsAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  const ids = [1, 2, 3, 4].map((n) => formString(data, `slot${n}`) ?? null);
  const state = await toFormState(() => setSlots(getDb(), viewer.id, ids));
  revalidatePath(`/u/${viewer.handle}`);
  return state;
}
