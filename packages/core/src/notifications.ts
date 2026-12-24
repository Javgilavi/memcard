import type { DbOrTx } from "@memcard/db";
import {
  communityNotifications,
  communityReplies,
  communityThreads,
  games,
  lists,
  moderationNotices,
  notifications,
  reviewComments,
  reviews,
  saves,
  userSuspensions,
  users,
} from "@memcard/db/schema";
import { and, count, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { visibleCommunityNotification } from "./community.ts";
import {
  type DecisionState,
  decisionState,
  NOTICE_SUBJECTS,
  type NoticeReason,
  type NoticeSubject,
  noticeNewsAt,
} from "./notices.ts";
import { shelfShown } from "./safety.ts";

/**
 * A player's inbox: likes and comments on their reviews and shelves, answers
 * where they commented (what moderators hid: left out), new followers, what
 * moderators decided about them and why (unread again when they answer an
 * appeal or take it back), and, where the community is on, replies in threads
 * they follow (hidden by moderators: left out). Each event notifies once:
 * liking again or following twice adds nothing, and taking a like or follow
 * back removes its notification while it's still unread.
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
    listId?: string | null;
    commentId?: string | null;
  },
) {
  if (event.userId === event.actorId) return;
  await db.insert(notifications).values(event).onConflictDoNothing();
}

/**
 * Kinds this version knows how to show (one added later, or seen by an older
 * deployment sharing the database, is left out rather than misread), and not
 * about comments, reviews or shelves moderators hid, or shelves that are private now. Needs
 * review_comments, reviews and lists left-joined.
 */
const KINDS: Kind[] = [
  "review_like",
  "follow",
  "review_comment",
  "comment_reply",
  "shelf_like",
  "shelf_comment",
  "shelf_comment_reply",
];
const visibleOwn = and(
  inArray(notifications.kind, KINDS),
  or(isNull(reviewComments.id), eq(reviewComments.isHidden, false)),
  or(isNull(notifications.saveId), eq(reviews.isHidden, false)),
  or(isNull(notifications.listId), shelfShown),
);

/** Takes back an unread notification when its like or follow is undone. */
export async function withdrawNotification(
  db: DbOrTx,
  event: {
    userId: string;
    actorId: string;
    kind: Kind;
    saveId?: string | null;
    listId?: string | null;
  },
) {
  await db
    .delete(notifications)
    .where(
      and(
        eq(notifications.userId, event.userId),
        eq(notifications.actorId, event.actorId),
        eq(notifications.kind, event.kind),
        event.saveId ? eq(notifications.saveId, event.saveId) : isNull(notifications.saveId),
        event.listId ? eq(notifications.listId, event.listId) : isNull(notifications.listId),
        isNull(notifications.readAt),
      ),
    );
}

interface Actor {
  handle: string;
  name: string;
  image: string | null;
}

export type InboxItem = { id: string; createdAt: Date; read: boolean } & (
  | {
      kind: "review_like" | "review_comment" | "comment_reply";
      actor: Actor;
      saveId: string;
      game: { title: string; slug: string };
    }
  | {
      kind: "shelf_like" | "shelf_comment" | "shelf_comment_reply";
      actor: Actor;
      shelf: { id: string; title: string; owner: string };
    }
  | { kind: "follow"; actor: Actor }
  | {
      kind: "community_reply" | "community_accepted";
      actor: Actor;
      threadId: string;
      threadTitle: string | null;
    }
  | {
      /** Something moderators decided about the player: no actor, moderators stay unnamed. */
      kind: "moderation";
      subject: NoticeSubject;
      reason: NoticeReason;
      title: string | null;
      state: DecisionState;
      /** When a suspension runs out by itself. */
      until: Date | null;
    }
);

const actorColumns = { handle: users.handle, name: users.name, image: users.image };

/** The newest notifications, unread and read, community ones merged in when `community` is on. */
export async function listInbox(
  db: DbOrTx,
  userId: string,
  options: { community: boolean; limit?: number },
): Promise<InboxItem[]> {
  const limit = options.limit ?? 40;
  const shelfOwner = alias(users, "shelf_owner");
  const [own, community, notices] = await Promise.all([
    db
      .select({
        id: notifications.id,
        kind: notifications.kind,
        saveId: notifications.saveId,
        readAt: notifications.readAt,
        createdAt: notifications.createdAt,
        actor: actorColumns,
        game: { title: games.title, slug: games.slug },
        listId: notifications.listId,
        shelf: lists.title,
        shelfOwner: shelfOwner.handle,
      })
      .from(notifications)
      .innerJoin(users, eq(users.id, notifications.actorId))
      .leftJoin(saves, eq(saves.id, notifications.saveId))
      .leftJoin(games, eq(games.id, saves.gameId))
      .leftJoin(reviewComments, eq(reviewComments.id, notifications.commentId))
      .leftJoin(reviews, eq(reviews.saveId, notifications.saveId))
      .leftJoin(lists, eq(lists.id, notifications.listId))
      .leftJoin(shelfOwner, eq(shelfOwner.id, lists.userId))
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
    db
      .select({
        id: moderationNotices.id,
        subject: moderationNotices.subject,
        reason: moderationNotices.reason,
        title: moderationNotices.title,
        answeredAt: moderationNotices.answeredAt,
        undoneAt: moderationNotices.undoneAt,
        readAt: moderationNotices.readAt,
        newsAt: noticeNewsAt.mapWith(moderationNotices.createdAt),
        until: userSuspensions.until,
        endedAt: userSuspensions.endedAt,
      })
      .from(moderationNotices)
      .leftJoin(userSuspensions, eq(userSuspensions.id, moderationNotices.targetId))
      .where(
        and(
          eq(moderationNotices.userId, userId),
          inArray(moderationNotices.subject, NOTICE_SUBJECTS),
        ),
      )
      .orderBy(desc(noticeNewsAt))
      .limit(limit),
  ]);

  const items: InboxItem[] = [];
  for (const row of own) {
    const base = { id: row.id, actor: row.actor, createdAt: row.createdAt, read: !!row.readAt };
    switch (row.kind) {
      case "follow":
        items.push({ ...base, kind: row.kind });
        break;
      case "shelf_like":
      case "shelf_comment":
      case "shelf_comment_reply": {
        const { listId: id, shelf: title, shelfOwner: owner } = row;
        if (id && title && owner)
          items.push({ ...base, kind: row.kind, shelf: { id, title, owner } });
        break;
      }
      default:
        if (row.saveId && row.game?.slug)
          items.push({ ...base, kind: row.kind, saveId: row.saveId, game: row.game });
    }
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
  for (const row of notices) {
    items.push({
      id: row.id,
      createdAt: row.newsAt,
      read: !!row.readAt,
      kind: "moderation",
      subject: row.subject,
      reason: row.reason,
      title: row.title,
      state: decisionState(row),
      until: row.until,
    });
  }
  return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit);
}

/** Unread notifications, for the badge on the bell. */
export async function countUnread(db: DbOrTx, userId: string, options: { community: boolean }) {
  const [[own], [community], [notices]] = await Promise.all([
    db
      .select({ n: count() })
      .from(notifications)
      .leftJoin(reviewComments, eq(reviewComments.id, notifications.commentId))
      .leftJoin(reviews, eq(reviews.saveId, notifications.saveId))
      .leftJoin(lists, eq(lists.id, notifications.listId))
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
    db
      .select({ n: count() })
      .from(moderationNotices)
      .where(
        and(
          eq(moderationNotices.userId, userId),
          isNull(moderationNotices.readAt),
          inArray(moderationNotices.subject, NOTICE_SUBJECTS),
        ),
      ),
  ]);
  return (own?.n ?? 0) + (community?.n ?? 0) + (notices?.n ?? 0);
}

/** Unread notifications since a date, grouped for the weekly email. */
export interface UnreadSummary {
  likes: number;
  comments: number;
  follows: number;
  community: number;
  notices: number;
}

/** What `countUnread` counts, only the ones that arrived since `since`, by kind. */
export async function summarizeUnread(
  db: DbOrTx,
  userId: string,
  options: { since: Date; community: boolean },
): Promise<UnreadSummary> {
  const [own, [community], [notices]] = await Promise.all([
    db
      .select({ kind: notifications.kind, n: count() })
      .from(notifications)
      .leftJoin(reviewComments, eq(reviewComments.id, notifications.commentId))
      .leftJoin(reviews, eq(reviews.saveId, notifications.saveId))
      .leftJoin(lists, eq(lists.id, notifications.listId))
      .where(
        and(
          eq(notifications.userId, userId),
          isNull(notifications.readAt),
          gte(notifications.createdAt, options.since),
          visibleOwn,
        ),
      )
      .groupBy(notifications.kind),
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
              gte(communityNotifications.createdAt, options.since),
              visibleCommunity,
            ),
          )
      : Promise.resolve([{ n: 0 }]),
    db
      .select({ n: count() })
      .from(moderationNotices)
      .where(
        and(
          eq(moderationNotices.userId, userId),
          isNull(moderationNotices.readAt),
          sql`${noticeNewsAt} >= ${options.since.toISOString()}::timestamptz`,
          inArray(moderationNotices.subject, NOTICE_SUBJECTS),
        ),
      ),
  ]);
  const of = (...kinds: Kind[]) =>
    own.filter((row) => kinds.includes(row.kind)).reduce((sum, row) => sum + row.n, 0);
  return {
    likes: of("review_like", "shelf_like"),
    comments: of("review_comment", "comment_reply", "shelf_comment", "shelf_comment_reply"),
    follows: of("follow"),
    community: community?.n ?? 0,
    notices: notices?.n ?? 0,
  };
}

/** The ids of inbox items, split by where they're stored, for markInboxRead. */
export function inboxIds(items: InboxItem[]) {
  const ids = { own: [] as string[], community: [] as string[], notices: [] as string[] };
  for (const item of items)
    (item.kind === "moderation"
      ? ids.notices
      : item.kind.startsWith("community_")
        ? ids.community
        : ids.own
    ).push(item.id);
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
  shown: { own: string[]; community: string[]; notices?: string[] },
  now = new Date(),
) {
  const notices = shown.notices ?? [];
  if (shown.own.length === 0 && shown.community.length === 0 && notices.length === 0) return;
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
    notices.length
      ? sql`(select max(${noticeNewsAt}) from ${moderationNotices}
          where ${moderationNotices.userId} = ${userId}
            and ${inArray(moderationNotices.id, notices)})`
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
    db
      .update(moderationNotices)
      .set({ readAt: now })
      .where(
        and(
          eq(moderationNotices.userId, userId),
          isNull(moderationNotices.readAt),
          sql`${noticeNewsAt} <= ${cutoff}`,
        ),
      ),
  ]);
}
