"use server";

import { setDigestPreferenceByToken } from "@memcard/core";
import { getDb } from "@memcard/db";
import { redirect } from "next/navigation";
import { digestAvailable, digestSecret, unsubscribePath } from "@/lib/digest";

/** "Turn it back on" after unsubscribing: the token alone says whose email it is. */
export async function resubscribeAction(token: string) {
  if (!digestAvailable()) return;
  const done = await setDigestPreferenceByToken(getDb(), digestSecret(), token, true);
  redirect(`${unsubscribePath(token)}${done ? "?on=1" : ""}`);
}
