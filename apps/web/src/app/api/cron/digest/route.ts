import { timingSafeEqual } from "node:crypto";
import { sendWeeklyDigests } from "@memcard/core";
import { getDb } from "@memcard/db";
import { sendEmail } from "@memcard/integrations";
import { NextResponse } from "next/server";
import { communityAvailable } from "@/lib/community-availability";
import { digestAvailable, digestDailyLimit, digestEmail } from "@/lib/digest";
import { emailConfig } from "@/lib/email";

/** Up to a minute on Vercel; new batches stop well before that. */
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
 * Sends this week's digests (vercel.json runs it daily). Running it more often
 * is safe: each player gets at most one a week, and the daily cap carries the
 * rest over to the next run.
 */
export async function GET(request: Request) {
  if (!authorized(request)) return new NextResponse("Unauthorized", { status: 401 });
  if (!digestAvailable() || !emailConfig)
    return NextResponse.json({ skipped: "email is not set up here" }, { status: 503 });
  const config = emailConfig;
  const result = await sendWeeklyDigests(getDb(), {
    dailyLimit: digestDailyLimit(),
    community: communityAvailable(),
    deadline: Date.now() + 40_000,
    send: (recipient, digest) =>
      sendEmail(config, digestEmail(recipient, digest)).catch((error) => {
        console.error("Sending a weekly digest failed:", error);
        throw error;
      }),
  });
  return NextResponse.json(result);
}
