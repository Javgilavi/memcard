import type { Db, DbOrTx } from "@memcard/db";
import {
  communityNotifications,
  moderationNotices,
  notifications,
  pushDevices,
  reportAnswers,
} from "@memcard/db/schema";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { assertWithinLimit } from "./limits.ts";
import { noticeNewsAt } from "./notices.ts";
import { countUnread, type InboxItem, listInbox } from "./notifications.ts";

/**
 * Notifications on players' phones and computers, even with memcard closed (web push). A player
 * turns them on in each browser where they want them: a device. After anything that notifies
 * someone, `pushNews` tells every device what's new in its player's inbox, once.
 */

/** More than anyone uses: past it, the one turned on longest ago goes. */
export const MAX_PUSH_DEVICES = 10;
/** How long a message that couldn't be sent is worth trying again. */
const RETRY_MS = 24 * 60 * 60 * 1000;

/** Where to write to a device, and the browser's own keys to seal it with. */
export type PushDevice = Pick<
  typeof pushDevices.$inferSelect,
  "id" | "endpoint" | "p256dh" | "auth"
>;

/**
 * Turns notifications on in a browser, for what happens from now on. An address belongs to one
 * browser: if another player had them on in it, it's this one's now.
 */
export async function addPushDevice(
  db: Db,
  userId: string,
  device: Omit<PushDevice, "id"> & { name: string },
  now = new Date(),
): Promise<PushDevice> {
  await assertWithinLimit(db, userId, "push");
  return db.transaction(async (tx) => {
    const { endpoint, p256dh, auth, name } = device;
    const values = { userId, endpoint, p256dh, auth, name, newsAt: now, createdAt: now };
    const [added] = await tx
      .insert(pushDevices)
      .values(values)
      .onConflictDoUpdate({ target: pushDevices.endpoint, set: values })
      .returning({ id: pushDevices.id });
    if (!added) throw new Error("The device was not added");
    const tooMany = tx
      .select({ id: pushDevices.id })
      .from(pushDevices)
      .where(eq(pushDevices.userId, userId))
      .orderBy(desc(pushDevices.createdAt), pushDevices.id)
      .offset(MAX_PUSH_DEVICES);
    await tx.delete(pushDevices).where(inArray(pushDevices.id, tooMany));
    return { id: added.id, endpoint, p256dh, auth };
  });
}

/** Where a player gets notifications, the last one they turned on first. */
export function listPushDevices(db: DbOrTx, userId: string) {
  return db
    .select({ id: pushDevices.id, name: pushDevices.name, since: pushDevices.createdAt })
    .from(pushDevices)
    .where(eq(pushDevices.userId, userId))
    .orderBy(desc(pushDevices.createdAt), pushDevices.id);
}

/** Turns them off on one of the player's devices. */
export async function removePushDevice(db: DbOrTx, userId: string, id: string) {
  await db.delete(pushDevices).where(and(eq(pushDevices.userId, userId), eq(pushDevices.id, id)));
}

/**
 * Turns them off on all of a player's devices, or all but the one they're using: with a new
 * password, whoever else had got in stops hearing about them too.
 */
export async function removeAllPushDevices(db: DbOrTx, userId: string, except?: string) {
  await db
    .delete(pushDevices)
    .where(and(eq(pushDevices.userId, userId), except ? ne(pushDevices.id, except) : undefined));
}

/** Someone signed in on a device: if it was another player's, that one stops hearing there. */
export async function claimPushDevice(db: DbOrTx, userId: string, id: string) {
  await db.delete(pushDevices).where(and(eq(pushDevices.id, id), ne(pushDevices.userId, userId)));
}

/** What to tell a device. */
export interface PushNews {
  /** Unread, and new since it was last told something; the newest first. */
  items: InboxItem[];
  /** Everything unread, for the number on the app's icon. */
  unread: number;
}

/** When the latest thing the player of device `d` hasn't read happened. */
const latestUnread = sql`(select max(at) from (
  select ${notifications.createdAt} as at from ${notifications}
    where ${notifications.userId} = d.user_id and ${notifications.readAt} is null
  union all
  select ${communityNotifications.createdAt} from ${communityNotifications}
    where ${communityNotifications.userId} = d.user_id and ${communityNotifications.readAt} is null
  union all
  select ${noticeNewsAt} from ${moderationNotices}
    where ${moderationNotices.userId} = d.user_id and ${moderationNotices.readAt} is null
  union all
  select ${reportAnswers.createdAt} from ${reportAnswers}
    where ${reportAnswers.userId} = d.user_id and ${reportAnswers.readAt} is null
) unread)`;

/**
 * Tells every device what's new since the last time. Runs after whatever notifies someone, and
 * every hour in case one of those was cut short. A device is marked as told before it is, so two
 * runs at once never tell it the same thing; if telling it fails, the mark goes back and the next
 * run tries again, for a day.
 */
export async function pushNews(
  db: Db,
  {
    community,
    send,
    now = new Date(),
  }: {
    community: boolean;
    /** "gone": the browser no longer listens there. */
    send: (device: PushDevice, news: PushNews) => Promise<"sent" | "gone" | "failed">;
    now?: Date;
  },
) {
  const due = await db.execute<PushDevice & { userId: string; since: string; latest: string }>(sql`
    with due as (
      select d.id, d.news_at as since, unread.latest
        from ${pushDevices} d cross join lateral (select ${latestUnread} as latest) unread
       where unread.latest > d.news_at
         for update of d)
    update ${pushDevices} d set news_at = due.latest from due where d.id = due.id
    returning d.id, d.user_id as "userId", d.endpoint, d.p256dh, d.auth,
      due.since::text as since, due.latest::text as latest`);

  // A player's devices show the same inbox.
  const inboxes = new Map<string, Promise<PushNews>>();
  const inboxOf = (userId: string) => {
    const inbox =
      inboxes.get(userId) ??
      Promise.all([
        listInbox(db, userId, { community, limit: 20 }),
        countUnread(db, userId, { community }),
      ]).then(([items, unread]) => ({ items: items.filter((item) => !item.read), unread }));
    inboxes.set(userId, inbox);
    return inbox;
  };

  const told = { sent: 0, gone: 0, failed: 0 };
  await Promise.all(
    due.map(async ({ userId, since, latest, ...device }) => {
      const { items, unread } = await inboxOf(userId);
      const news = items.filter((item) => item.createdAt > new Date(since));
      // What isn't shown to them (moderators hid it) isn't told either.
      if (news.length === 0) return;
      const result = await send(device, { items: news, unread });
      told[result] += 1;
      if (result === "gone") await db.delete(pushDevices).where(eq(pushDevices.id, device.id));
      else if (result === "failed" && now.getTime() - new Date(latest).getTime() < RETRY_MS)
        await db
          .update(pushDevices)
          .set({ newsAt: sql`${since}::timestamptz` })
          // Unless another run has told it something newer meanwhile.
          .where(
            and(eq(pushDevices.id, device.id), eq(pushDevices.newsAt, sql`${latest}::timestamptz`)),
          );
    }),
  );
  return told;
}
