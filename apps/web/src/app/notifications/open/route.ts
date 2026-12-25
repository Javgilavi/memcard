import { markNotificationRead } from "@memcard/core";
import { getDb } from "@memcard/db";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { safeNext } from "@/lib/safe-next";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";

/** Where a phone's notification leads (lib/push.ts): marks it read, then goes to what it's about. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const id = z.uuid().safeParse(searchParams.get("id"));
  const viewer = await getViewer();
  if (viewer && id.success && socialAvailable())
    await markNotificationRead(getDb(), viewer.id, id.data);
  redirect(safeNext(searchParams.get("to") ?? "/notifications"));
}
