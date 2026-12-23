import { timingSafeEqual } from "node:crypto";
import { getDb } from "@memcard/db";
import { isAccountsWorkflow, syncDueAccounts } from "@memcard/integrations";
import { NextResponse } from "next/server";
import { siteUrl, syncConfig } from "@/lib/integrations";

/** Up to a minute on Vercel; no new account starts after 40 seconds. */
export const maxDuration = 60;

/**
 * Whether the request comes from Vercel Cron (`Authorization: Bearer <CRON_SECRET>`) or from
 * our hourly GitHub workflow, which sends a token GitHub signed.
 */
async function authorized(request: Request) {
  const [scheme, token] = (request.headers.get("authorization") ?? "").split(" ");
  // Three parts: a signed token, never the secret.
  if (scheme === "Bearer" && token?.split(".").length === 3)
    return isAccountsWorkflow(token, siteUrl(request));
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Refreshes connected Steam and League accounts (hourly from
 * .github/workflows/accounts-sync.yml, daily from vercel.json as a fallback; the worker does the
 * same where it runs). Accounts it doesn't reach
 * go first next time.
 */
export async function GET(request: Request) {
  if (!(await authorized(request))) return new NextResponse("Unauthorized", { status: 401 });
  const { results, skipped } = await syncDueAccounts(getDb(), syncConfig(), {
    deadline: Date.now() + 40_000,
  });
  const failed = results.filter((r) => r.outcome.status !== "ok").length;
  console.log(
    `[accounts-sync] ${results.length} synced, ${failed} need attention, ${skipped} left`,
  );
  return NextResponse.json({ synced: results.length, failed, skipped });
}
