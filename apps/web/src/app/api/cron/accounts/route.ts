import {
  type AskSteam,
  checkSales,
  tellBadgesEarnedMeanwhile,
  tellMonthEnded,
  tellRecommenders,
  tellReleases,
  tellYearEnded,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { playersWithNews, syncDueAccounts } from "@memcard/integrations";
import { NextResponse } from "next/server";
import { syncConfig } from "@/lib/integrations";
import { pushNewsAfter, remindOfDaily } from "@/lib/push";
import { askSales } from "@/lib/sales";
import { fromScheduler } from "@/lib/scheduler";

/** Up to a minute on Vercel; no new account starts after 40 seconds. */
export const maxDuration = 60;

/** Loaded only when there's something to ask. Once and briefly: in an hour there's another go. */
const askSteam: AskSteam = async (appIds) => {
  const { SteamStoreClient, steamReleases } = await import("@memcard/catalogue");
  return steamReleases(appIds, new SteamStoreClient({ attempts: 1, timeoutMs: 8_000 }));
};

/**
 * Every hour. First reminds of the daily puzzle where it's evening, which can't wait. Then it
 * refreshes connected Steam and League accounts: that often, Steam's totals tell when someone
 * played, not just on which day (core/playtime.ts). Then tells players who followed their
 * recommendations, which games they were waiting for are out and, once a day, which ones on their
 * wishlist are on sale; on the first of a month, that the last one is there to look back on, or the whole year on
 * 1 January; and which badges they
 * earned meanwhile. The worker does the same where it runs, but for the reminders. Accounts it doesn't reach go first next time.
 */
export async function GET(request: Request) {
  if (!fromScheduler(request)) return new NextResponse("Unauthorized", { status: 401 });
  const started = Date.now();
  // The rest doesn't depend on it.
  await remindOfDaily().catch((error) => console.error("[daily]", error));
  const { results, skipped } = await syncDueAccounts(getDb(), syncConfig(), {
    deadline: started + 40_000,
  });
  const failed = results.filter((r) => r.outcome.status !== "ok").length;
  console.log(
    `[accounts-sync] ${results.length} synced, ${failed} need attention, ${skipped} left`,
  );
  await tellRecommenders(getDb());
  await tellReleases(getDb(), askSteam);
  const years = await tellYearEnded(getDb());
  if (years > 0) console.log(`[year] ${years} told that theirs is ready`);
  const months = await tellMonthEnded(getDb());
  if (months > 0) console.log(`[month] ${months} told that theirs is ready`);
  const sales = await checkSales(getDb(), askSales, { deadline: started + 45_000 });
  if (sales.players + sales.left > 0)
    console.log(`[sales] ${sales.players} players, ${sales.told} told, ${sales.left} left`);
  await tellBadgesEarnedMeanwhile(getDb(), playersWithNews(results), {
    deadline: started + 50_000,
  });
  // Also in case a server stopped before it had told someone.
  pushNewsAfter();
  return NextResponse.json({ synced: results.length, failed, skipped });
}
