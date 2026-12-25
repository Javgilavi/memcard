import { type AskSteam, tellRecommenders, tellReleases } from "@memcard/core";
import { getDb } from "@memcard/db";
import { syncDueAccounts } from "@memcard/integrations";
import { NextResponse } from "next/server";
import { syncConfig } from "@/lib/integrations";
import { pushNewsAfter } from "@/lib/push";
import { fromScheduler } from "@/lib/scheduler";

/** Up to a minute on Vercel; no new account starts after 40 seconds. */
export const maxDuration = 60;

/** Loaded only when there's something to ask. Once and briefly: in an hour there's another go. */
const askSteam: AskSteam = async (appIds) => {
  const { SteamStoreClient, steamReleases } = await import("@memcard/catalogue");
  return steamReleases(appIds, new SteamStoreClient({ attempts: 1, timeoutMs: 8_000 }));
};

/**
 * Refreshes connected Steam and League accounts, hourly: that often, Steam's totals tell when
 * someone played, not just on which day (core/playtime.ts). Then tells players who followed their
 * recommendations, and which games they were waiting for are out. The worker does the same where it
 * runs. Accounts it doesn't reach go first next time.
 */
export async function GET(request: Request) {
  if (!fromScheduler(request)) return new NextResponse("Unauthorized", { status: 401 });
  const { results, skipped } = await syncDueAccounts(getDb(), syncConfig(), {
    deadline: Date.now() + 40_000,
  });
  const failed = results.filter((r) => r.outcome.status !== "ok").length;
  console.log(
    `[accounts-sync] ${results.length} synced, ${failed} need attention, ${skipped} left`,
  );
  await tellRecommenders(getDb());
  await tellReleases(getDb(), askSteam);
  // Also in case a server stopped before it had told someone.
  pushNewsAfter();
  return NextResponse.json({ synced: results.length, failed, skipped });
}
