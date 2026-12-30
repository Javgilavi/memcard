import { remindModerators, sendWeeklyDigests } from "@memcard/core";
import { getDb } from "@memcard/db";
import { sendEmail } from "@memcard/integrations/email";
import { NextResponse } from "next/server";
import { alikeFinder } from "@/lib/catalogue-cache";
import { communityAvailable } from "@/lib/community-availability";
import { digestAvailable, digestDailyLimit, digestEmail } from "@/lib/digest";
import { emailConfig, sendModerationEmail } from "@/lib/email";
import { fromScheduler } from "@/lib/scheduler";

/** Up to a minute on Vercel; new batches stop well before that. */
export const maxDuration = 60;

/** Logged here; core counts it and tries again on the next run. */
const orLog = (sending: Promise<void>, what: string) =>
  sending.catch((error) => {
    console.error(`Sending ${what} failed:`, error);
    throw error;
  });

/**
 * Tells moderators what waits for them, and sends this week's digests (vercel.json runs it daily).
 * Running it more often is safe: a moderator gets at most one email a day and each player one a
 * week, and the daily cap carries the rest over to the next run.
 */
export async function GET(request: Request) {
  if (!fromScheduler(request)) return new NextResponse("Unauthorized", { status: 401 });
  if (!digestAvailable() || !emailConfig)
    return NextResponse.json({ skipped: "email is not set up here" }, { status: 503 });
  const config = emailConfig;
  const community = communityAvailable();
  const moderators = community
    ? await remindModerators(getDb(), (reminder) =>
        orLog(sendModerationEmail(reminder), "a moderator's email"),
      )
    : null;
  const digests = await sendWeeklyDigests(getDb(), {
    dailyLimit: digestDailyLimit(),
    community,
    deadline: Date.now() + 40_000,
    findAlike: alikeFinder,
    send: (recipient, digest) =>
      orLog(sendEmail(config, digestEmail(recipient, digest)), "a weekly digest"),
  });
  return NextResponse.json({ ...digests, moderators });
}
