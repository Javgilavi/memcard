import type { DbOrTx } from "@memcard/db";
import { emailDigests, users } from "@memcard/db/schema";
import { eq, sql } from "drizzle-orm";
import { waitingFor } from "./decisions.ts";
import { needsEmailVerification } from "./email-verification.ts";

/**
 * An email to moderators when reports or appeals wait for them. Whoever reports something, or
 * appeals, should hear back soon (the EU Digital Services Act asks for it too), and nobody opens
 * the moderation page every day. A scheduled run calls this daily. It writes when something arrived
 * since the last email, or a week later if things still wait, and once a day at most.
 */

const DAY = 24 * 60 * 60 * 1000;
/** Half a day under a week, for runs that start a little early. */
const WEEK = 6.5 * DAY;

export interface ModeratorReminder {
  email: string;
  /** Reports and appeals waiting for them. */
  waiting: number;
  /** When the one that has waited longest arrived. */
  oldest: Date;
}

export async function remindModerators(
  db: DbOrTx,
  send: (reminder: ModeratorReminder) => Promise<void>,
  now = new Date(),
): Promise<{ sent: number; failed: number }> {
  const today = `${now.toISOString().slice(0, 10)}T00:00:00Z`;
  const weekAgo = new Date(now.getTime() - WEEK).toISOString();
  const { remindedAt } = emailDigests;
  const due = await db.execute<{
    id: string;
    email: string;
    waiting: number;
    oldest: Date | string;
    reminded_at: Date | string | null;
  }>(sql`
    select ${users.id}, ${users.email}, w.waiting, w.oldest, ${remindedAt}
    from ${users}
    cross join lateral (
      select count(*)::int as waiting, min(at) as oldest, max(at) as newest
      from ${waitingFor(sql`${users.id}`)} open
    ) w
    left join ${emailDigests} on ${emailDigests.userId} = ${users.id}
    where ${users.role} = 'admin' and w.waiting > 0 and (${remindedAt} is null
      or (${remindedAt} < ${today} and (w.newest > ${remindedAt} or ${remindedAt} < ${weekAgo})))`);

  const result = { sent: 0, failed: 0 };
  for (const { id: userId, email, waiting, oldest, reminded_at: before } of due) {
    // Only to confirmed addresses, like the weekly email.
    if (await needsEmailVerification(db, userId)) continue;
    // Claimed before it's sent, so two runs at once don't both write.
    const claimed = await db
      .insert(emailDigests)
      .values({ userId, remindedAt: now })
      .onConflictDoUpdate({
        target: emailDigests.userId,
        set: { remindedAt: now },
        setWhere: sql`${remindedAt} is null or ${remindedAt} < ${today}`,
      })
      .returning({ userId: emailDigests.userId });
    if (claimed.length === 0) continue;
    try {
      await send({ email, waiting, oldest: new Date(oldest) });
      result.sent += 1;
    } catch {
      // The next run tries again.
      result.failed += 1;
      await db
        .update(emailDigests)
        .set({ remindedAt: before ? new Date(before) : null })
        .where(eq(emailDigests.userId, userId));
    }
  }
  return result;
}
