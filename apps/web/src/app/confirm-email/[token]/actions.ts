"use server";

import { confirmEmailChange } from "@memcard/core";
import { getDb } from "@memcard/db";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { emailAvailable, sendEmailChangedNotice } from "@/lib/email";
import { getViewer, refreshViewer } from "@/lib/session";

/** Changes the address: the emailed token alone says whose it is and to which address. */
export async function confirmEmailAction(token: string) {
  if (!emailAvailable() || typeof token !== "string") return;
  const changed = await confirmEmailChange(getDb(), token);
  if (changed) {
    if (changed.tell) {
      const email = changed.tell;
      after(() =>
        sendEmailChangedNotice({ email }).catch((error) =>
          console.error("Telling the old address about its change failed:", error),
        ),
      );
    }
    if ((await getViewer())?.id === changed.userId) await refreshViewer();
  }
  redirect(`/confirm-email/${encodeURIComponent(token)}?done=${changed ? "yes" : "no"}`);
}
