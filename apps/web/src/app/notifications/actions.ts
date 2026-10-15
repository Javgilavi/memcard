"use server";

import { markInboxRead } from "@memcard/core";
import { getDb } from "@memcard/db";
import { communityAvailable } from "@/lib/community-availability";
import { getViewer } from "@/lib/session";

/** Marks the inbox read up to the newest notification the page showed. */
export async function markInboxReadAction(upTo: string) {
  const viewer = await getViewer();
  const seen = new Date(upTo);
  if (!viewer || Number.isNaN(seen.getTime())) return;
  // Never past now: a forged date can't pre-read notifications that haven't arrived.
  const now = new Date();
  await markInboxRead(getDb(), viewer.id, {
    community: communityAvailable(),
    upTo: seen > now ? now : seen,
    now,
  });
}
