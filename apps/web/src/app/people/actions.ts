"use server";

import {
  assertWithinLimit,
  findSteamFriends,
  follow,
  isCoreError,
  stopBeingFound,
  unfollow,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { readSteamFriends } from "@memcard/integrations";
import { revalidatePath } from "next/cache";
import type { SteamFriendsResult } from "@/components/people/steam-friends";
import { coreErrorMessage } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { syncConfig } from "@/lib/integrations";
import { pushNewsAfter } from "@/lib/push";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { viewerMatches } from "@/lib/taste";

/** Follow or unfollow from the People page; the home page's friend rows follow along. */
export async function followPersonAction(targetId: string, following: boolean) {
  const viewer = await requireViewer("/people");
  try {
    const options = { notify: socialAvailable(), blocks: socialAvailable() };
    if (following) await follow(getDb(), viewer.id, targetId, options);
    else await unfollow(getDb(), viewer.id, targetId, options);
  } catch (error) {
    if (isCoreError(error)) return { ok: false, message: coreErrorMessage(error) };
    throw error;
  }
  if (following) pushNewsAfter();
  revalidatePath("/people");
  revalidatePath("/");
  return { ok: true };
}

/** Asks Steam who the player's friends are and shows those who are here and looked for theirs too. */
export async function findSteamFriendsAction(): Promise<SteamFriendsResult> {
  const viewer = await requireViewer("/people");
  const db = getDb();
  if (!socialAvailable()) return { status: "error", message: t("errors.generic") };
  try {
    // It uses Steam's quota, like a sync.
    await assertWithinLimit(db, viewer.id, "sync");
    const read = await readSteamFriends(db, viewer.id, syncConfig());
    if (read.status === "error") return { status: "error", message: read.error };
    // With a private list there's nobody to look for, but their friends can find them.
    const people = await findSteamFriends(db, viewer.id, read.status === "ok" ? read.ids : []);
    pushNewsAfter();
    const matches = await viewerMatches(people);
    return {
      status: read.status,
      people: people.map((person) => ({ ...person, match: matches?.get(person.id) })),
    };
  } catch (error) {
    if (isCoreError(error)) return { status: "error", message: coreErrorMessage(error) };
    throw error;
  }
}

/** Their Steam friends can't find them here any more. */
export async function stopBeingFoundAction() {
  const viewer = await requireViewer("/people");
  await stopBeingFound(getDb(), viewer.id);
  revalidatePath("/people");
  revalidatePath("/settings/connections");
}
