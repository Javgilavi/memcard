import type { Db, DbOrTx } from "@memcard/db";
import { dailyProgress, dailyReminders, pushDevices } from "@memcard/db/schema";
import { eq, inArray, sql } from "drizzle-orm";
import { getDailyRecord, utcDay } from "./daily.ts";
import { assertWithinLimit } from "./limits.ts";
import { countUnread } from "./notifications.ts";
import { isTimeZone } from "./playtime.ts";
import { type PushDevice, removePushDevice } from "./push.ts";

/**
 * A nudge for the daily puzzle, for players who ask for it: in the evening where they live, on the
 * devices where they have notifications on, unless they've finished the puzzle. It keeps up a habit;
 * it doesn't chase anyone. Whoever stops playing hears no more until they're back.
 */

/** The evening: the job that sends them runs every hour, and may miss one. */
const EVENING = { from: 19, until: 22 };
/** Days without playing after which it goes quiet. */
const QUIET_AFTER_DAYS = 3;

/** The hour of the day it is somewhere, 0 to 23. */
function hourIn(timeZone: string, now: Date) {
  const hour = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" });
  return Number(hour.format(now));
}

export async function getDailyReminder(db: DbOrTx, userId: string) {
  const [row] = await db
    .select({ timeZone: dailyReminders.timeZone, since: dailyReminders.createdAt })
    .from(dailyReminders)
    .where(eq(dailyReminders.userId, userId));
  return row ?? null;
}

/** Turns it on. `timeZone` is the browser's: UTC, if it doesn't say a real one. */
export async function setDailyReminder(
  db: DbOrTx,
  userId: string,
  timeZone: string,
  now = new Date(),
) {
  await assertWithinLimit(db, userId, "push");
  const zone = isTimeZone(timeZone) ? timeZone : "UTC";
  await db
    .insert(dailyReminders)
    .values({ userId, timeZone: zone, createdAt: now })
    .onConflictDoUpdate({ target: dailyReminders.userId, set: { timeZone: zone } });
}

/** The player is somewhere else now. Nothing happens if they don't have it on. */
export async function moveDailyReminder(db: DbOrTx, userId: string, timeZone: string) {
  if (!isTimeZone(timeZone)) return;
  await db.update(dailyReminders).set({ timeZone }).where(eq(dailyReminders.userId, userId));
}

export async function stopDailyReminder(db: DbOrTx, userId: string) {
  await db.delete(dailyReminders).where(eq(dailyReminders.userId, userId));
}

export interface DailyNudge {
  /** The day of the puzzle. */
  day: string;
  /** Days in a row, up to the one before. */
  streak: number;
  /** What they haven't read in their inbox, for the number on the app's icon. */
  unread: number;
}

/**
 * Reminds everyone whose evening it is, once. They're marked first, so two runs at once never remind
 * the same player, and one that couldn't be sent isn't tried again: tomorrow there's another.
 */
export async function remindDaily(
  db: Db,
  {
    community,
    send,
    now = new Date(),
  }: {
    community: boolean;
    /** "gone": the browser no longer listens there. */
    send: (device: PushDevice, nudge: DailyNudge) => Promise<"sent" | "gone" | "failed">;
    now?: Date;
  },
) {
  const told = { sent: 0, gone: 0, failed: 0 };
  const zones = await db.selectDistinct({ zone: dailyReminders.timeZone }).from(dailyReminders);
  const evening = zones
    .map(({ zone }) => zone)
    .filter((zone) => hourIn(zone, now) >= EVENING.from && hourIn(zone, now) < EVENING.until);
  if (evening.length === 0) return told;

  const day = utcDay(now);
  const at = sql`${now.toISOString()}::timestamptz`;
  const finishedSince = (days: number) => sql`exists (
    select from ${dailyProgress} p
     where p.user_id = r.user_id and p.completed_at is not null
       and p.day between ${day}::date - ${days}::int and ${day}::date)`;
  const due = await db.execute<{ userId: string }>(sql`
    update ${dailyReminders} r set reminded_at = ${at}
     where ${inArray(sql`r.time_zone`, evening)}
       and (r.reminded_at is null or r.reminded_at < ${at} - interval '12 hours')
       and exists (select from ${pushDevices} d where d.user_id = r.user_id)
       and (r.created_at > ${at} - ${QUIET_AFTER_DAYS} * interval '1 day'
            or ${finishedSince(QUIET_AFTER_DAYS)})
       and not ${finishedSince(0)}
    returning r.user_id as "userId"`);
  if (due.length === 0) return told;

  const people = due.map(({ userId }) => userId);
  const devices = await db
    .select({
      userId: pushDevices.userId,
      id: pushDevices.id,
      endpoint: pushDevices.endpoint,
      p256dh: pushDevices.p256dh,
      auth: pushDevices.auth,
    })
    .from(pushDevices)
    .where(inArray(pushDevices.userId, people));
  await Promise.all(
    people.map(async (person) => {
      const [{ streak }, unread] = await Promise.all([
        getDailyRecord(db, person, day),
        countUnread(db, person, { community }),
      ]);
      const theirs = devices.filter(({ userId }) => userId === person);
      await Promise.all(
        theirs.map(async ({ userId, ...device }) => {
          const result = await send(device, { day, streak, unread });
          told[result] += 1;
          if (result === "gone") await removePushDevice(db, userId, device.id);
        }),
      );
    }),
  );
  return told;
}
