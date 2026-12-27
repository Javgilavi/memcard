import type { DbOrTx } from "@memcard/db";
import {
  communityNotifications,
  communityReplies,
  communityThreads,
  games,
  lists,
  moderationNotices,
  notifications,
  playedWith,
  recommendations,
  reportAnswers,
  reviewComments,
  reviews,
  saves,
  userSuspensions,
  users,
} from "@memcard/db/schema";
import { and, count, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { BADGES, type BadgeId, badgeId } from "./badges.ts";
import { visibleCommunityNotification } from "./community.ts";
import { type GameSummary, isGoty, primaryGenreSlug } from "./games.ts";
import { monthBefore } from "./months.ts";
import {
  type DecisionState,
  decisionState,
  NOTICE_SUBJECTS,
  type NoticeReason,
  type NoticeSubject,
  noticeNewsAt,
  type ReportOutcome,
  type ReportSubject,
} from "./notices.ts";
import type { RecommendationReason } from "./recommendations.ts";
import { shelfShown } from "./safety.ts";
import { listSaleNews, unreadSales } from "./sales.ts";

/**
 * A player's inbox: likes and comments on their reviews and shelves, answers
 * where they commented (what moderators hid: left out), new followers,
 * friends from Steam who are here now, games people recommend and who played
 * the ones they recommended, people who say they played together
 * (core/played-with.ts), games they waited for that came out
 * (core/releases.ts) or are on sale (core/sales.ts), their year in games once
 * it's over (core/wrapped.ts), badges they earned (core/badges.ts), what
 * moderators decided about them and
 * why (unread again when they answer an appeal or take it back) or about what
 * they reported (unread again when that's taken back), and, where the
 * community is on, replies in threads they follow (hidden by moderators: left
 * out). Each event notifies once:
 * liking again or following twice adds nothing, and taking a like or follow
 * back removes its notification while it's still unread.
 */

type Kind = (typeof notifications.$inferInsert)["kind"];

const visibleCommunity = visibleCommunityNotification;

/** What `actorId` did that `userId` hears about. */
interface NewsEvent {
  userId: string;
  actorId: string;
  kind: Kind;
  saveId?: string | null;
  listId?: string | null;
  commentId?: string | null;
  recommendationId?: string | null;
  playedWithId?: string | null;
}

export async function notify(db: DbOrTx, event: NewsEvent) {
  await notifyMany(db, [event]);
}

/** The same for several players at once. */
export async function notifyMany(db: DbOrTx, events: NewsEvent[]) {
  const wanted = events.filter((event) => event.userId !== event.actorId);
  if (wanted.length > 0) await db.insert(notifications).values(wanted).onConflictDoNothing();
}

/**
 * Kinds this version knows how to show (one added later, or seen by an older
 * deployment sharing the database, is left out rather than misread), and not
 * about comments, reviews or shelves moderators hid, or shelves that are private now. Needs
 * review_comments, reviews and lists left-joined. Sales go apart: one for many games.
 */
const KINDS: Kind[] = [
  "review_like",
  "follow",
  "review_comment",
  "comment_reply",
  "shelf_like",
  "shelf_comment",
  "shelf_comment_reply",
  "steam_friend",
  "recommendation",
  "recommendation_played",
  "played_with",
  "release",
  "year",
  "month",
  "badge",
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

type SaleNews = Awaited<ReturnType<typeof listSaleNews>>[number];

export type InboxItem = { id: string; createdAt: Date; read: boolean } & (
  | {
      /** `played_with`: the actor says so of the player, on a save of theirs. */
      kind: "review_like" | "review_comment" | "comment_reply" | "played_with";
      actor: Actor;
      saveId: string;
      game: { title: string; slug: string };
    }
  | {
      kind: "shelf_like" | "shelf_comment" | "shelf_comment_reply";
      actor: Actor;
      shelf: { id: string; title: string; owner: string };
    }
  | { kind: "follow" | "steam_friend"; actor: Actor }
  | {
      /** The actor thinks the player should play it, or did play it when the player said so. */
      kind: "recommendation" | "recommendation_played";
      actor: Actor;
      game: { title: string; slug: string };
      reason: RecommendationReason;
    }
  | {
      /** A game they had on their wishlist or in their queue is out: nobody did it. */
      kind: "release";
      game: Pick<
        GameSummary,
        "slug" | "title" | "coverUrl" | "firstReleasedOn" | "primaryGenre" | "goty"
      >;
    }
  | {
      /** Games on their wishlist are on sale: a few of them, and how many there are. */
      kind: "sale";
      games: SaleNews["games"];
      total: number;
      /** The player's handle: it leads to their wishlist. */
      owner: string;
    }
  | {
      /** The year is over: theirs is there to look back on. */
      kind: "year";
      year: number;
      /** The player's handle: it leads to a page of theirs. */
      owner: string;
    }
  | {
      /** A month is over (YYYY-MM): the same, for a month. */
      kind: "month";
      month: string;
      owner: string;
    }
  | {
      /** The badges they earned with one thing they did: several, after bringing a library. */
      kind: "badge";
      badges: BadgeId[];
      /** The player's handle: it leads to a page of theirs. */
      owner: string;
    }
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
  | {
      /** What moderators decided about something the player reported. */
      kind: "report";
      subject: ReportSubject;
      title: string | null;
      outcome: ReportOutcome;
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
  const player = alias(users, "player");
  const [own, community, notices, answers, sales] = await Promise.all([
    db
      .select({
        id: notifications.id,
        kind: notifications.kind,
        saveId: saves.id,
        readAt: notifications.readAt,
        createdAt: notifications.createdAt,
        actor: actorColumns,
        game: {
          slug: games.slug,
          title: games.title,
          coverUrl: games.coverUrl,
          firstReleasedOn: games.firstReleasedOn,
          primaryGenre: primaryGenreSlug,
          goty: isGoty,
        },
        listId: notifications.listId,
        shelf: lists.title,
        shelfOwner: shelfOwner.handle,
        reason: recommendations.reason,
        badge: notifications.badge,
        owner: player.handle,
      })
      .from(notifications)
      .innerJoin(player, eq(player.id, notifications.userId))
      .leftJoin(users, eq(users.id, notifications.actorId))
      .leftJoin(playedWith, eq(playedWith.id, notifications.playedWithId))
      .leftJoin(saves, eq(saves.id, sql`coalesce(${notifications.saveId}, ${playedWith.saveId})`))
      .leftJoin(recommendations, eq(recommendations.id, notifications.recommendationId))
      .leftJoin(
        games,
        eq(
          games.id,
          sql`coalesce(${saves.gameId}, ${recommendations.gameId}, ${notifications.gameId})`,
        ),
      )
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
    db
      .select({
        id: reportAnswers.id,
        subject: reportAnswers.subject,
        title: reportAnswers.title,
        outcome: reportAnswers.outcome,
        readAt: reportAnswers.readAt,
        createdAt: reportAnswers.createdAt,
      })
      .from(reportAnswers)
      .where(eq(reportAnswers.userId, userId))
      .orderBy(desc(reportAnswers.createdAt))
      .limit(limit),
    listSaleNews(db, userId, limit),
  ]);

  const items: InboxItem[] = [];
  for (const row of own) {
    const { id, createdAt, actor } = row;
    const news = { id, createdAt, read: !!row.readAt };
    if (row.kind === "release") {
      if (row.game) items.push({ ...news, kind: row.kind, game: row.game });
      continue;
    }
    if (row.kind === "year") {
      // They're told in the first days of the next one.
      const year = createdAt.getUTCFullYear() - 1;
      items.push({ ...news, kind: row.kind, year, owner: row.owner });
      continue;
    }
    if (row.kind === "month") {
      const month = monthBefore(createdAt.toISOString().slice(0, 7));
      items.push({ ...news, kind: row.kind, month, owner: row.owner });
      continue;
    }
    if (row.kind === "badge") {
      const badge = badgeId(row.badge);
      if (!badge) continue;
      const last = items.at(-1);
      if (last?.kind === "badge" && last.createdAt.getTime() === createdAt.getTime())
        last.badges = BADGES.map(({ id }) => id).filter(
          (id) => id === badge || last.badges.includes(id),
        );
      else items.push({ ...news, kind: row.kind, badges: [badge], owner: row.owner });
      continue;
    }
    if (!actor) continue;
    const base = { ...news, actor };
    const game = row.game && { slug: row.game.slug, title: row.game.title };
    switch (row.kind) {
      case "follow":
      case "steam_friend":
        items.push({ ...base, kind: row.kind });
        break;
      case "shelf_like":
      case "shelf_comment":
      case "shelf_comment_reply": {
        const { listId, shelf: title, shelfOwner: owner } = row;
        if (listId && title && owner)
          items.push({ ...base, kind: row.kind, shelf: { id: listId, title, owner } });
        break;
      }
      case "recommendation":
      case "recommendation_played":
        if (row.reason && game) items.push({ ...base, kind: row.kind, game, reason: row.reason });
        break;
      case "sale": // Listed apart.
        break;
      default:
        if (row.saveId && game) items.push({ ...base, kind: row.kind, saveId: row.saveId, game });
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
  for (const { readAt, ...answer } of answers)
    items.push({ ...answer, kind: "report", read: !!readAt });
  for (const news of sales) items.push({ ...news, kind: "sale" });
  return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit);
}

/** What's unread for a player, newer than `since` if given: where it's kept, and what counts. */
const unreadOwn = (userId: string, since?: Date) =>
  and(
    eq(notifications.userId, userId),
    isNull(notifications.readAt),
    since ? gte(notifications.createdAt, since) : undefined,
    visibleOwn,
  );

function countCommunity(db: DbOrTx, userId: string, since?: Date) {
  return db
    .select({ n: count() })
    .from(communityNotifications)
    .innerJoin(communityThreads, eq(communityThreads.id, communityNotifications.threadId))
    .leftJoin(communityReplies, eq(communityReplies.id, communityNotifications.replyId))
    .where(
      and(
        eq(communityNotifications.userId, userId),
        isNull(communityNotifications.readAt),
        since ? gte(communityNotifications.createdAt, since) : undefined,
        visibleCommunity,
      ),
    );
}

function countNotices(db: DbOrTx, userId: string, since?: Date) {
  return db
    .select({ n: count() })
    .from(moderationNotices)
    .where(
      and(
        eq(moderationNotices.userId, userId),
        isNull(moderationNotices.readAt),
        since ? sql`${noticeNewsAt} >= ${since.toISOString()}::timestamptz` : undefined,
        inArray(moderationNotices.subject, NOTICE_SUBJECTS),
      ),
    );
}

function countAnswers(db: DbOrTx, userId: string, since?: Date) {
  return db
    .select({ n: count() })
    .from(reportAnswers)
    .where(
      and(
        eq(reportAnswers.userId, userId),
        isNull(reportAnswers.readAt),
        since ? gte(reportAnswers.createdAt, since) : undefined,
      ),
    );
}

/** Unread notifications, for the badge on the bell: on every page, so in one query. */
export async function countUnread(db: DbOrTx, userId: string, options: { community: boolean }) {
  const own = db
    .select({
      // Badges earned at once are one notification.
      n: sql<number>`count(distinct case when ${notifications.kind} = 'badge'
        then ${notifications.createdAt}::text else ${notifications.id}::text end)`,
    })
    .from(notifications)
    .leftJoin(reviewComments, eq(reviewComments.id, notifications.commentId))
    .leftJoin(reviews, eq(reviews.saveId, notifications.saveId))
    .leftJoin(lists, eq(lists.id, notifications.listId))
    .where(unreadOwn(userId));
  const community = options.community ? countCommunity(db, userId) : sql`0`;
  const [row] = await db.execute<{ n: number }>(sql`
    select (${own} + ${community} + ${countNotices(db, userId)} + ${countAnswers(db, userId)}
      + (select times from (${unreadSales(userId)}) sales))::int as n`);
  return row?.n ?? 0;
}

/** Unread notifications since a date, grouped for the weekly email. */
export interface UnreadSummary {
  likes: number;
  comments: number;
  follows: number;
  /** Friends from Steam who are here now. */
  steamFriends: number;
  /** Games people recommended to them, and people who played what they recommended. */
  recommendations: number;
  recommendationsPlayed: number;
  /** People who say they played a game with them. */
  playedWith: number;
  /** Games they waited for that came out. */
  releases: number;
  /** Games on their wishlist that are on sale. */
  sales: number;
  /** Their year in games: one, when it's over. */
  years: number;
  /** Their month in games: one, in the first days of the next. */
  months: number;
  badges: number;
  community: number;
  notices: number;
  /** What was decided about what they reported. */
  answers: number;
}

/** What `countUnread` counts, only the ones that arrived since `since`, by kind. */
export async function summarizeUnread(
  db: DbOrTx,
  userId: string,
  options: { since: Date; community: boolean },
): Promise<UnreadSummary> {
  const { since } = options;
  const [own, [community], [notices], [answers], [sales]] = await Promise.all([
    db
      .select({ kind: notifications.kind, n: count() })
      .from(notifications)
      .leftJoin(reviewComments, eq(reviewComments.id, notifications.commentId))
      .leftJoin(reviews, eq(reviews.saveId, notifications.saveId))
      .leftJoin(lists, eq(lists.id, notifications.listId))
      .where(unreadOwn(userId, since))
      .groupBy(notifications.kind),
    options.community ? countCommunity(db, userId, since) : Promise.resolve([{ n: 0 }]),
    countNotices(db, userId, since),
    countAnswers(db, userId, since),
    db.execute<{ games: number }>(unreadSales(userId, since)),
  ]);
  const of = (...kinds: Kind[]) =>
    own.filter((row) => kinds.includes(row.kind)).reduce((sum, row) => sum + row.n, 0);
  return {
    likes: of("review_like", "shelf_like"),
    comments: of("review_comment", "comment_reply", "shelf_comment", "shelf_comment_reply"),
    follows: of("follow"),
    steamFriends: of("steam_friend"),
    recommendations: of("recommendation"),
    recommendationsPlayed: of("recommendation_played"),
    playedWith: of("played_with"),
    releases: of("release"),
    sales: sales?.games ?? 0,
    years: of("year"),
    months: of("month"),
    badges: of("badge"),
    community: community?.n ?? 0,
    notices: notices?.n ?? 0,
    answers: answers?.n ?? 0,
  };
}

/** Where a notification is kept. */
const placeOf = ({ kind }: InboxItem) => {
  if (kind === "moderation") return "notices";
  if (kind === "report") return "answers";
  return kind.startsWith("community_") ? "community" : "own";
};

/** Marks one notification read: the player opened it from outside the inbox (their phone). */
export async function markNotificationRead(
  db: DbOrTx,
  userId: string,
  id: string,
  now = new Date(),
) {
  const together = sql`(select created_at from ${notifications} told
    where told.id = ${id} and told.user_id = ${userId} and told.kind in ('sale', 'badge'))`;
  await Promise.all([
    ...[notifications, communityNotifications, moderationNotices, reportAnswers].map((table) =>
      db
        .update(table)
        .set({ readAt: now })
        .where(and(eq(table.id, id), eq(table.userId, userId), isNull(table.readAt))),
    ),
    // One for each game or badge, shown as one.
    db
      .update(notifications)
      .set({ readAt: now })
      .where(
        and(
          eq(notifications.userId, userId),
          inArray(notifications.kind, ["sale", "badge"]),
          eq(notifications.createdAt, together),
          isNull(notifications.readAt),
        ),
      ),
  ]);
}

/** The ids of inbox items, split by where they're kept, for markInboxRead. */
export function inboxIds(items: InboxItem[]) {
  const ids: Record<ReturnType<typeof placeOf>, string[]> = {
    own: [],
    community: [],
    notices: [],
    answers: [],
  };
  for (const item of items) ids[placeOf(item)].push(item.id);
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
  shown: Partial<ReturnType<typeof inboxIds>>,
  now = new Date(),
) {
  const kept = [
    { table: notifications, at: sql`${notifications.createdAt}`, ids: shown.own },
    {
      table: communityNotifications,
      at: sql`${communityNotifications.createdAt}`,
      ids: shown.community,
    },
    { table: moderationNotices, at: noticeNewsAt, ids: shown.notices },
    { table: reportAnswers, at: sql`${reportAnswers.createdAt}`, ids: shown.answers },
  ];
  const newest = kept.flatMap(({ table, at, ids }) =>
    ids?.length
      ? sql`(select max(${at}) from ${table}
          where ${table.userId} = ${userId} and ${inArray(table.id, ids)})`
      : [],
  );
  if (newest.length === 0) return;
  const cutoff = sql`(select greatest(${sql.join(newest, sql`, `)}))`;
  await Promise.all(
    kept.map(({ table, at }) =>
      db
        .update(table)
        .set({ readAt: now })
        .where(and(eq(table.userId, userId), isNull(table.readAt), sql`${at} <= ${cutoff}`)),
    ),
  );
}
