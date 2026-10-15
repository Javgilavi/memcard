import type { DbOrTx } from "@memcard/db";
import {
  communityNotifications,
  communityThreads,
  games,
  notifications,
  saves,
  users,
} from "@memcard/db/schema";
import { and, count, desc, eq, isNull, lte } from "drizzle-orm";

/**
 * A player's inbox: likes on their reviews, new followers and, where the
 * community is on, replies to their threads. Each event notifies once: liking
 * again or following twice adds nothing, and taking a like or follow back
 * removes its notification while it's still unread.
 */

type Kind = (typeof notifications.$inferInsert)["kind"];

export async function notify(
  db: DbOrTx,
  event: { userId: string; actorId: string; kind: Kind; saveId?: string | null },
) {
  if (event.userId === event.actorId) return;
  await db
    .insert(notifications)
    .values({ ...event, saveId: event.saveId ?? null })
    .onConflictDoNothing();
}

/** Takes back an unread notification when its like or follow is undone. */
export async function withdrawNotification(
  db: DbOrTx,
  event: { userId: string; actorId: string; kind: Kind; saveId?: string | null },
) {
  await db
    .delete(notifications)
    .where(
      and(
        eq(notifications.userId, event.userId),
        eq(notifications.actorId, event.actorId),
        eq(notifications.kind, event.kind),
        event.saveId ? eq(notifications.saveId, event.saveId) : isNull(notifications.saveId),
        isNull(notifications.readAt),
      ),
    );
}

interface Actor {
  handle: string;
  name: string;
  image: string | null;
}

export type InboxItem = { id: string; actor: Actor; createdAt: Date; read: boolean } & (
  | { kind: "review_like"; saveId: string; game: { title: string; slug: string } }
  | { kind: "follow" }
  | { kind: "community_reply" | "community_accepted"; threadId: string; threadTitle: string | null }
);

const actorColumns = { handle: users.handle, name: users.name, image: users.image };

/** The newest notifications, unread and read, community ones merged in when `community` is on. */
export async function listInbox(
  db: DbOrTx,
  userId: string,
  options: { community: boolean; limit?: number },
): Promise<InboxItem[]> {
  const limit = options.limit ?? 40;
  const [own, community] = await Promise.all([
    db
      .select({
        id: notifications.id,
        kind: notifications.kind,
        saveId: notifications.saveId,
        readAt: notifications.readAt,
        createdAt: notifications.createdAt,
        actor: actorColumns,
        game: { title: games.title, slug: games.slug },
      })
      .from(notifications)
      .innerJoin(users, eq(users.id, notifications.actorId))
      .leftJoin(saves, eq(saves.id, notifications.saveId))
      .leftJoin(games, eq(games.id, saves.gameId))
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(limit),
    options.community
      ? db
          .select({
            id: communityNotifications.id,
            kind: communityNotifications.kind,
            threadId: communityNotifications.threadId,
            // A spoiler title stays hidden here too.
            title: communityThreads.title,
            hasSpoilers: communityThreads.hasSpoilers,
            readAt: communityNotifications.readAt,
            createdAt: communityNotifications.createdAt,
            actor: actorColumns,
          })
          .from(communityNotifications)
          .innerJoin(communityThreads, eq(communityThreads.id, communityNotifications.threadId))
          .innerJoin(users, eq(users.id, communityNotifications.actorId))
          .where(eq(communityNotifications.userId, userId))
          .orderBy(desc(communityNotifications.createdAt))
          .limit(limit)
      : Promise.resolve([]),
  ]);

  const items: InboxItem[] = [];
  for (const row of own) {
    const base = { id: row.id, actor: row.actor, createdAt: row.createdAt, read: !!row.readAt };
    if (row.kind === "follow") items.push({ ...base, kind: "follow" });
    else if (row.saveId && row.game?.slug)
      items.push({ ...base, kind: "review_like", saveId: row.saveId, game: row.game });
  }
  for (const row of community) {
    items.push({
      id: row.id,
      actor: row.actor,
      createdAt: row.createdAt,
      read: !!row.readAt,
      kind: row.kind === "accepted" ? "community_accepted" : "community_reply",
      threadId: row.threadId,
      threadTitle: row.hasSpoilers ? null : row.title,
    });
  }
  return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit);
}

/** Unread notifications, for the badge on the bell. */
export async function countUnread(db: DbOrTx, userId: string, options: { community: boolean }) {
  const [[own], [community]] = await Promise.all([
    db
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
    options.community
      ? db
          .select({ n: count() })
          .from(communityNotifications)
          .where(
            and(eq(communityNotifications.userId, userId), isNull(communityNotifications.readAt)),
          )
      : Promise.resolve([{ n: 0 }]),
  ]);
  return (own?.n ?? 0) + (community?.n ?? 0);
}

/**
 * Marks the inbox read up to `upTo` (the newest notification the player has
 * seen), so one that arrives while the page is open stays unread.
 */
export async function markInboxRead(
  db: DbOrTx,
  userId: string,
  options: { community: boolean; upTo: Date; now?: Date },
) {
  const now = options.now ?? new Date();
  await Promise.all([
    db
      .update(notifications)
      .set({ readAt: now })
      .where(
        and(
          eq(notifications.userId, userId),
          isNull(notifications.readAt),
          lte(notifications.createdAt, options.upTo),
        ),
      ),
    options.community
      ? db
          .update(communityNotifications)
          .set({ readAt: now })
          .where(
            and(
              eq(communityNotifications.userId, userId),
              isNull(communityNotifications.readAt),
              lte(communityNotifications.createdAt, options.upTo),
            ),
          )
      : null,
  ]);
}
