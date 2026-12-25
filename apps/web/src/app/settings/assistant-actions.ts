"use server";

import { disconnectApp } from "@memcard/core";
import { getDb } from "@memcard/db";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/session";

/** Disconnects an AI assistant: its tokens stop working at once (lib/assistant-tokens.ts). */
export async function disconnectAssistantAction(clientId: string) {
  const viewer = await requireViewer("/settings/connections");
  await disconnectApp(getDb(), viewer.id, clientId);
  revalidatePath("/settings/connections");
}
