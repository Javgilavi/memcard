"use server";

import { setDigestPreferenceByToken } from "@memcard/core";
import { getDb } from "@memcard/db";
import { redirect } from "next/navigation";
import { digestAvailable, digestSecrets, unsubscribePath } from "@/lib/digest";

/** Turns the weekly email off or back on: the signed token alone says whose it is. */
export async function setWeeklyEmailByTokenAction(token: string, weekly: boolean) {
  if (!digestAvailable()) return;
  const done = await setDigestPreferenceByToken(getDb(), digestSecrets(), token, weekly === true);
  redirect(`${unsubscribePath(token)}?done=${done ? (weekly ? "on" : "off") : "invalid"}`);
}
