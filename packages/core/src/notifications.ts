import type { DbOrTx } from "@memcard/db";
import {
  communityNotifications,
  communityReplies,
  communityThreads,
  games,
  notifications,
  reviewComments,
  saves,
  users,
} from "@memcard/db/schema";
import { and, count, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { visibleCommunityNotification } from "./community.ts";

/**
 * A player's inbox: likes and comments on their reviews, answers where they
 * commented (comments moderators hid: left out), new followers and, where the
 * community is on, replies in threads they follow (hidden by moderators: left out). Each event notifies once: liking
 * again or following twice adds nothing, and taking a like or follow back
 * removes its notification while it's still unread.
 */

type Kind = (typeof notifications.$inferInsert)["kind"];

const visibleCommunity = visibleCommunityNotification;

export async function notify(
  db: DbOrTx,
  event: {
    userId: string;
    actorId: string;
    kind: Kind;
    saveId?: string | null;
    commentId?: string | null;
  },
) {
  if (event.userId === event.actorId) return;
  await db
    .insert(notifications)
    .values({ ...event, saveId: event.saveId ?? null, commentId: event.commentId ?? null })
    .onConflictDoNothing();
}

/**
 * Kinds this version knows how to show (one added later, or seen by an older
 * deployment sharing the database, is left out rather than misread), and not
 * about comments moderators hid. Needs review_comments left-joined.
 */
const KINDS: Kind[] = ["review_like", "follow", "review_comment", "comment_reply"];
const visibleOwn = and(
  inArray(notifications.kind, KINDS),
  or(isNull(reviewComments.id), eq(reviewComments.isHidden, false)),
);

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
  | {
      kind: "review_like" | "review_comment" | "comment_reply";
      saveId: string;
      game: { title: string; slug: string };
    }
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
      .leftJoin(reviewComments, eq(reviewComments.id, notifications.commentId))
      .where(and(eq(notifications.userId, userId), visibleOwn))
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
          .leftJoin(communityReplies, eq(communityReplies.id, communityNotifications.replyId))
          .innerJoin(users, eq(users.id, communityNotifications.actorId))
          .where(and(eq(communityNotifications.userId, userId), visibleCommunity))
          .orderBy(desc(communityNotifications.createdAt))
          .limit(limit)
      : Promise.resolve([]),
  ]);

  const items: InboxItem[] = [];
  for (const row of own) {
    const base = { id: row.id, actor: row.actor, createdAt: row.createdAt, read: !!row.readAt };
    if (row.kind === "follow") items.push({ ...base, kind: "follow" });
    else if (row.saveId && row.game?.slug)
      items.push({ ...base, kind: row.kind, saveId: row.saveId, game: row.game });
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
      .leftJoin(reviewComments, eq(reviewComments.id, notifications.commentId))
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt), visibleOwn)),
    options.community
      ? db
          .select({ n: count() })
          .from(communityNotifications)
          .innerJoin(communityThreads, eq(communityThreads.id, communityNotifications.threadId))
          .leftJoin(communityReplies, eq(communityReplies.id, communityNotifications.replyId))
          .where(
            and(
              eq(communityNotifications.userId, userId),
              isNull(communityNotifications.readAt),
              visibleCommunity,
            ),
          )
      : Promise.resolve([{ n: 0 }]),
  ]);
  return (own?.n ?? 0) + (community?.n ?? 0);
}

/** The ids of inbox items, split by where they're stored, for markInboxRead. */
export function inboxIds(items: InboxItem[]) {
  const ids = { own: [] as string[], community: [] as string[] };
  for (const item of items)
    (item.kind.startsWith("community_") ? ids.community : ids.own).push(item.id);
  return ids;
}

/**
 * Marks the inbox read up to the newest notification the player was shown,
 * found by id so the cut-off is the database's own timestamp (pages see
 * milliseconds, the database keeps microseconds). Everything older goes with
 * it, including unread ones past the end of the list; one that arrived while
 * the page was open stays unread. Ids that aren't the player's are ignored.
 */
export async function markInboxRead(
  db: DbOrTx,
  userId: string,
  shown: { own: string[]; community: string[] },
  now = new Date(),
) {
  if (shown.own.length === 0 && shown.community.length === 0) return;
  const newest = [
    shown.own.length
      ? sql`(select max(${notifications.createdAt}) from ${notifications}
          where ${notifications.userId} = ${userId} and ${inArray(notifications.id, shown.own)})`
      : null,
    shown.community.length
      ? sql`(select max(${communityNotifications.createdAt}) from ${communityNotifications}
          where ${communityNotifications.userId} = ${userId}
            and ${inArray(communityNotifications.id, shown.community)})`
      : null,
  ].filter((part) => part !== null);
  const cutoff = sql`(select greatest(${sql.join(newest, sql`, `)}))`;
  await Promise.all([
    db
      .update(notifications)
      .set({ readAt: now })
      .where(
        and(
          eq(notifications.userId, userId),
          isNull(notifications.readAt),
          lte(notifications.createdAt, cutoff),
        ),
      ),
    db
      .update(communityNotifications)
      .set({ readAt: now })
      .where(
        and(
          eq(communityNotifications.userId, userId),
          isNull(communityNotifications.readAt),
          lte(communityNotifications.createdAt, cutoff),
        ),
      ),
  ]);
}
