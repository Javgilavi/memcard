"use server";

import { markInboxRead } from "@memcard/core";
import { getDb } from "@memcard/db";
import { z } from "zod";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";

const shownSchema = z.object({
  own: z.array(z.uuid()).max(100),
  community: z.array(z.uuid()).max(100),
  notices: z.array(z.uuid()).max(100).default([]),
});

/** Marks the notifications the inbox showed as read (only the viewer's own). */
export async function markInboxReadAction(shown: {
  own: string[];
  community: string[];
  notices: string[];
}) {
  const viewer = await getViewer();
  const parsed = shownSchema.safeParse(shown);
  if (!viewer || !socialAvailable() || !parsed.success) return;
  await markInboxRead(getDb(), viewer.id, parsed.data);
}
