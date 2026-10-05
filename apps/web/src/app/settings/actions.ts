"use server";

import { setAvatar, setSlots, updateProfile } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { type FormState, formString, toFormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { deleteStoredAvatar, storeAvatar, UploadError } from "@/lib/media";
import { refreshViewer, requireViewer } from "@/lib/session";

export async function updateProfileAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  const state = await toFormState(() =>
    updateProfile(getDb(), viewer.id, {
      name: formString(data, "name") ?? "",
      handle: formString(data, "handle") ?? "",
      bio: formString(data, "bio") ?? "",
    }),
  );
  if (state?.ok) await refreshViewer();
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

/** Picks a preset avatar, or `null` to go back to initials. Removes any uploaded picture it replaces. */
export async function chooseAvatarAction(image: string | null): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  const state = await toFormState(() => setAvatar(getDb(), viewer.id, image));
  if (state?.ok && viewer.image !== image) await deleteStoredAvatar(viewer.id, viewer.image);
  if (state?.ok) await refreshViewer();
  revalidatePath("/", "layout");
  return state;
}

export async function uploadAvatarAction(_state: FormState, data: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings");
  const file = data.get("avatar");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, message: t("settings.avatarPick") };
  let url: string;
  try {
    url = await storeAvatar(viewer.id, file);
  } catch (error) {
    if (error instanceof UploadError) return { ok: false, message: error.message };
    throw error;
  }
  const state = await toFormState(() => setAvatar(getDb(), viewer.id, url));
  if (state?.ok) await deleteStoredAvatar(viewer.id, viewer.image);
  else await deleteStoredAvatar(viewer.id, url);
  if (state?.ok) await refreshViewer();
  revalidatePath("/", "layout");
  return state;
}
