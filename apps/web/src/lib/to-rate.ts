import "server-only";
import { countGamesToRate, listGamesToRate } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cookies } from "next/headers";
import { RATE_SKIPS_COOKIE, readRateSkips } from "./rate-skips";

const skipped = async () => readRateSkips((await cookies()).get(RATE_SKIPS_COOKIE)?.value);

/** The viewer's games to rate (core/to-rate.ts), without the ones they skipped in this browser. */
export async function viewerToRate(userId: string) {
  const skip = await skipped();
  return { ...(await listGamesToRate(getDb(), userId, { skip })), skipped: skip.length };
}

export const countViewerToRate = async (userId: string) =>
  countGamesToRate(getDb(), userId, { skip: await skipped() });
