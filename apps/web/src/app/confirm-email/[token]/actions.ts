"use server";

import { confirmEmailChange } from "@memcard/core";
import { getDb } from "@memcard/db";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { emailAvailable, sendEmailChangedNotice } from "@/lib/email";
import { getViewer, getViewerEmail, refreshViewer } from "@/lib/session";

/** Changes the address: the emailed token alone says whose it is and to which address. */
export async function confirmEmailAction(token: string, email: string) {
  if (!emailAvailable() || typeof token !== "string") return;
  const changed = await confirmEmailChange(getDb(), token);
  if (changed) {
    if (changed.tell) {
      const old = changed.tell;
      after(() =>
        sendEmailChangedNotice({ email: old }).catch((error) =>
          console.error("Telling the old address about its change failed:", error),
        ),
      );
    }
    if ((await getViewer())?.id === changed.userId) await refreshViewer();
  }
  // Pressed twice, or sent again on a slow connection: the first one did it.
  const done = changed || (await getViewerEmail()) === email;
  redirect(`/confirm-email/${encodeURIComponent(token)}?done=${done ? "yes" : "no"}`);
}
