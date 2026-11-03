import { timingSafeEqual } from "node:crypto";
import { getDb } from "@memcard/db";
import { syncAllAccounts } from "@memcard/integrations";
import { NextResponse } from "next/server";
import { syncConfig } from "@/lib/integrations";

/** Up to a minute on Vercel; no new account starts after 40 seconds. */
export const maxDuration = 60;

/** Whether the request carries `Authorization: Bearer <CRON_SECRET>` (what Vercel Cron sends). */
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Refreshes connected Steam and League accounts (vercel.json runs it daily; the
 * worker does the same every six hours where it runs). Accounts it doesn't reach
 * go first next time.
 */
export async function GET(request: Request) {
  if (!authorized(request)) return new NextResponse("Unauthorized", { status: 401 });
  const { results, skipped } = await syncAllAccounts(getDb(), syncConfig(), {
    deadline: Date.now() + 40_000,
  });
  const failed = results.filter((r) => r.outcome.status !== "ok").length;
  console.log(
    `[accounts-sync] ${results.length} synced, ${failed} need attention, ${skipped} left`,
  );
  return NextResponse.json({ synced: results.length, failed, skipped });
}
