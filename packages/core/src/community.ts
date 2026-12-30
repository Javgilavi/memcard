import type { Db, DbOrTx } from "@memcard/db";
import {
  communityBookmarks,
  communityHelpful,
  communityNotifications,
  communityReplies,
  communityReports,
  communityThreadFollows,
  communityThreads,
  follows,
  games,
  users,
} from "@memcard/db/schema";
import { and, asc, count, desc, eq, exists, gte, isNull, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { assertNotBlocked, notBlockedWith } from "./blocks.ts";
import { CoreError, forbidden, notFound } from "./errors.ts";
import { escapeLike, isGoty, normalizeSearchText, primaryGenreSlug } from "./games.ts";
import { assertWithinLimit, sentAgainSince } from "./limits.ts";
import { tellReporters, tellWriter } from "./notices.ts";
import { parseNote, parseReport } from "./reasons.ts";
import { assertCanPostPublicly, assertNotSuspended } from "./standing.ts";
import { parse } from "./validation.ts";

export const COMMUNITY_KINDS = ["debate", "question", "guide", "discovery"] as const;
export const COMMUNITY_TOPICS = [
  "general",
  "lore",
  "tips",
  "easter_egg",
  "builds",
  "achievements",
] as const;

const threadSchema = z.object({
  gameId: z.uuid(),
  kind: z.enum(COMMUNITY_KINDS),
  topic: z.enum(COMMUNITY_TOPICS).default("general"),
  title: z.string().trim().min(8).max(140),
  body: z.string().trim().min(20).max(20_000),
  hasSpoilers: z.boolean().default(false),
});
const editThreadSchema = threadSchema.omit({ gameId: true });
const replySchema = z.object({
  body: z.string().trim().min(2).max(10_000),
  hasSpoilers: z.boolean().default(false),
});
export type CommunityKind = (typeof COMMUNITY_KINDS)[number];
export type CommunityTopic = (typeof COMMUNITY_TOPICS)[number];

async function moderator(db: DbOrTx, userId: string) {
  const [user] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId));
  return user?.role === "admin";
}

export const isCommunityModerator = moderator;

/** Readable by visitors. Thread titles with spoilers are masked by the UI. A search looks for every word in the title, the text and the game's title. */
export async function listCommunityThreads(
  db: DbOrTx,
  options: {
    gameId?: string;
    authorId?: string;
    viewerId?: string;
    kind?: CommunityKind;
    topic?: CommunityTopic;
    sort?: "active" | "recent" | "helpful";
    scope?: "all" | "following" | "saved";
    query?: string;
    page?: number;
    limit?: number;
  } = {},
) {
  const limit = Math.max(1, Math.min(options.limit ?? 16, 40));
  const page = Math.max(1, Math.min(options.page ?? 1, 1000));
  const words = normalizeSearchText(options.query?.slice(0, 100) ?? "").split(" ");
  // Replies from people the viewer blocked (or who blocked them) are left out of the thread, so out of its count too.
  const hiddenReplies = notBlockedWith(options.viewerId, sql`r.author_id`);
  const replyCount = sql<number>`(select count(*)::int from community_replies r where r.thread_id = ${communityThreads.id} and not r.is_hidden${hiddenReplies ? sql` and ${hiddenReplies}` : sql``})`;
  const helpfulCount = sql<number>`(select count(*)::int from community_helpful h where h.thread_id = ${communityThreads.id})`;
  const filters = [eq(communityThreads.isHidden, false)];
  const notBlocked = notBlockedWith(options.viewerId, communityThreads.authorId);
  if (notBlocked) filters.push(notBlocked);
  if (options.gameId) filters.push(eq(communityThreads.gameId, options.gameId));
  if (options.authorId) filters.push(eq(communityThreads.authorId, options.authorId));
  if (options.kind) filters.push(eq(communityThreads.kind, options.kind));
  if (options.topic) filters.push(eq(communityThreads.topic, options.topic));
  const text = sql`memcard_search_text(concat_ws(' ', ${communityThreads.title}, ${communityThreads.body}, ${games.title}))`;
  for (const word of words.filter(Boolean).slice(0, 8))
    filters.push(sql`${text} like ${`%${escapeLike(word)}%`}`);
  if (options.scope === "following" && options.viewerId) {
    filters.push(
      exists(
        db
          .select()
          .from(follows)
          .where(
            and(
              eq(follows.followerId, options.viewerId),
              eq(follows.followedId, communityThreads.authorId),
            ),
          ),
      ),
    );
  }
  if (options.scope === "saved" && options.viewerId) {
    filters.push(
      exists(
        db
          .select()
          .from(communityBookmarks)
          .where(
            and(
              eq(communityBookmarks.userId, options.viewerId),
              eq(communityBookmarks.threadId, communityThreads.id),
            ),
          ),
      ),
    );
  }
  const rows = await db
    .select({
      id: communityThreads.id,
      gameId: games.id,
      gameSlug: games.slug,
      gameTitle: games.title,
      gameCover: games.coverUrl,
      gameGenre: primaryGenreSlug,
      gameGoty: isGoty,
      gameReleased: games.firstReleasedOn,
      authorId: users.id,
      authorHandle: users.handle,
      authorName: users.name,
      authorImage: users.image,
      kind: communityThreads.kind,
      topic: communityThreads.topic,
      title: communityThreads.title,
      body: communityThreads.body,
      hasSpoilers: communityThreads.hasSpoilers,
      isLocked: communityThreads.isLocked,
      replyCount,
      helpfulCount,
      createdAt: communityThreads.createdAt,
      lastActivityAt: communityThreads.lastActivityAt,
    })
    .from(communityThreads)
    .innerJoin(games, eq(games.id, communityThreads.gameId))
    .innerJoin(users, eq(users.id, communityThreads.authorId))
    .where(and(...filters))
    .orderBy(
      options.sort === "recent"
        ? desc(communityThreads.createdAt)
        : options.sort === "helpful"
          ? desc(helpfulCount)
          : desc(communityThreads.lastActivityAt),
      desc(communityThreads.id),
    )
    .limit(limit + 1)
    .offset((page - 1) * limit);
  return { threads: rows.slice(0, limit), hasMore: rows.length > limit, page };
}

export async function getCommunityThread(db: DbOrTx, id: string, viewerId?: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [thread] = await db
    .select({
      id: communityThreads.id,
      gameId: games.id,
      gameSlug: games.slug,
      gameTitle: games.title,
      gameCover: games.coverUrl,
      gameGenre: primaryGenreSlug,
      gameGoty: isGoty,
      gameReleased: games.firstReleasedOn,
      authorId: users.id,
      authorHandle: users.handle,
      authorName: users.name,
      authorImage: users.image,
      kind: communityThreads.kind,
      topic: communityThreads.topic,
      title: communityThreads.title,
      body: communityThreads.body,
      hasSpoilers: communityThreads.hasSpoilers,
      isLocked: communityThreads.isLocked,
      isHidden: communityThreads.isHidden,
      createdAt: communityThreads.createdAt,
      updatedAt: communityThreads.updatedAt,
    })
    .from(communityThreads)
    .innerJoin(games, eq(games.id, communityThreads.gameId))
    .innerJoin(users, eq(users.id, communityThreads.authorId))
    .where(eq(communityThreads.id, id));
  if (!thread || (thread.isHidden && !(viewerId && (await moderator(db, viewerId))))) return null;
  const [replies, reactions, followsThread, bookmarks] = await Promise.all([
    db
      .select({
        id: communityReplies.id,
        authorId: users.id,
        authorHandle: users.handle,
        authorName: users.name,
        authorImage: users.image,
        body: communityReplies.body,
        hasSpoilers: communityReplies.hasSpoilers,
        isAccepted: communityReplies.isAccepted,
        createdAt: communityReplies.createdAt,
        updatedAt: communityReplies.updatedAt,
      })
      .from(communityReplies)
      .innerJoin(users, eq(users.id, communityReplies.authorId))
      .where(
        and(
          eq(communityReplies.threadId, id),
          eq(communityReplies.isHidden, false),
          // Replies by someone the viewer blocked, or who blocked them, are left out.
          notBlockedWith(viewerId, communityReplies.authorId),
        ),
      )
      .orderBy(desc(communityReplies.isAccepted), asc(communityReplies.createdAt)),
    db
      .select({ userId: communityHelpful.userId })
      .from(communityHelpful)
      .where(eq(communityHelpful.threadId, id)),
    viewerId
      ? db
          .select()
          .from(communityThreadFollows)
          .where(
            and(
              eq(communityThreadFollows.threadId, id),
              eq(communityThreadFollows.userId, viewerId),
            ),
          )
      : Promise.resolve([]),
    viewerId
      ? db
          .select()
          .from(communityBookmarks)
          .where(and(eq(communityBookmarks.threadId, id), eq(communityBookmarks.userId, viewerId)))
      : Promise.resolve([]),
  ]);
  return {
    ...thread,
    replies,
    helpfulCount: reactions.length,
    helped: reactions.some((r) => r.userId === viewerId),
    following: followsThread.length > 0,
    bookmarked: bookmarks.length > 0,
  };
}

export async function createCommunityThread(db: Db, authorId: string, raw: unknown) {
  const input = parse(threadSchema, raw);
  await assertCanPostPublicly(db, authorId);
  const [game] = await db.select({ id: games.id }).from(games).where(eq(games.id, input.gameId));
  if (!game) throw notFound("Game");
  const [before] = await db
    .select({ id: communityThreads.id })
    .from(communityThreads)
    .where(
      and(
        eq(communityThreads.authorId, authorId),
        eq(communityThreads.gameId, input.gameId),
        eq(communityThreads.title, input.title),
        eq(communityThreads.body, input.body),
        eq(communityThreads.isHidden, false),
        gte(communityThreads.createdAt, sentAgainSince()),
      ),
    );
  if (before) return before;
  const [recent] = await db
    .select({ n: count() })
    .from(communityThreads)
    .where(
      and(
        eq(communityThreads.authorId, authorId),
        gte(communityThreads.createdAt, new Date(Date.now() - 3_600_000)),
      ),
    );
  if ((recent?.n ?? 0) >= 5)
    throw new CoreError("invalid", "You can start five discussions per hour.");
  return db.transaction(async (tx) => {
    const [thread] = await tx
      .insert(communityThreads)
      .values({ ...input, authorId })
      .returning({ id: communityThreads.id });
    if (!thread) throw new Error("Thread could not be created");
    await tx.insert(communityThreadFollows).values({ threadId: thread.id, userId: authorId });
    return thread;
  });
}

export async function updateCommunityThread(db: Db, actorId: string, id: string, raw: unknown) {
  const input = parse(editThreadSchema, raw);
  await assertCanPostPublicly(db, actorId);
  const [thread] = await db.select().from(communityThreads).where(eq(communityThreads.id, id));
  if (!thread) throw notFound("Discussion");
  if (thread.authorId !== actorId) throw forbidden();
  await db.update(communityThreads).set(input).where(eq(communityThreads.id, id));
  return { gameId: thread.gameId };
}

export async function deleteCommunityThread(db: Db, actorId: string, id: string) {
  const [thread] = await db.select().from(communityThreads).where(eq(communityThreads.id, id));
  if (!thread) throw notFound("Discussion");
  if (thread.authorId !== actorId && !(await moderator(db, actorId))) throw forbidden();
  await db.delete(communityThreads).where(eq(communityThreads.id, id));
  return { gameId: thread.gameId };
}

export async function createCommunityReply(
  db: Db,
  authorId: string,
  threadId: string,
  raw: unknown,
) {
  const input = parse(replySchema, raw);
  await assertCanPostPublicly(db, authorId);
  const [recent] = await db
    .select({ n: count() })
    .from(communityReplies)
    .where(
      and(
        eq(communityReplies.authorId, authorId),
        gte(communityReplies.createdAt, new Date(Date.now() - 3_600_000)),
      ),
    );
  if ((recent?.n ?? 0) >= 30)
    throw new CoreError("invalid", "You can write thirty replies per hour.");
  return db.transaction(async (tx) => {
    const [thread] = await tx
      .select()
      .from(communityThreads)
      .where(eq(communityThreads.id, threadId))
      .for("update");
    if (!thread || thread.isHidden) throw notFound("Discussion");
    if (thread.isLocked) throw new CoreError("forbidden", "This discussion is closed.");
    // No replying in the threads of someone you blocked, or who blocked you.
    await assertNotBlocked(tx, authorId, thread.authorId);
    const [before] = await tx
      .select({ id: communityReplies.id })
      .from(communityReplies)
      .where(
        and(
          eq(communityReplies.threadId, threadId),
          eq(communityReplies.authorId, authorId),
          eq(communityReplies.body, input.body),
          eq(communityReplies.isHidden, false),
          gte(communityReplies.createdAt, sentAgainSince()),
        ),
      );
    if (before) return before;
    const [reply] = await tx
      .insert(communityReplies)
      .values({ ...input, threadId, authorId })
      .returning({ id: communityReplies.id });
    if (!reply) throw new Error("Reply could not be created");
    await tx
      .update(communityThreads)
      .set({ lastActivityAt: new Date() })
      .where(eq(communityThreads.id, threadId));
    const subscribers = await tx
      .select({ userId: communityThreadFollows.userId })
      .from(communityThreadFollows)
      .where(
        and(
          eq(communityThreadFollows.threadId, threadId),
          // Nobody hears about a reply from someone they blocked, or who blocked them.
          notBlockedWith(authorId, communityThreadFollows.userId),
        ),
      );
    const recipients = subscribers.map((r) => r.userId).filter((id) => id !== authorId);
    if (recipients.length)
      await tx
        .insert(communityNotifications)
        .values(
          recipients.map((userId) => ({
            userId,
            actorId: authorId,
            threadId,
            replyId: reply.id,
            kind: "reply" as const,
          })),
        )
        .onConflictDoNothing();
    return reply;
  });
}

export async function updateCommunityReply(db: Db, actorId: string, id: string, raw: unknown) {
  const input = parse(replySchema, raw);
  await assertCanPostPublicly(db, actorId);
  const [reply] = await db.select().from(communityReplies).where(eq(communityReplies.id, id));
  if (!reply) throw notFound("Reply");
  if (reply.authorId !== actorId) throw forbidden();
  await db.update(communityReplies).set(input).where(eq(communityReplies.id, id));
  return reply.threadId;
}

export async function deleteCommunityReply(db: Db, actorId: string, id: string) {
  const [reply] = await db.select().from(communityReplies).where(eq(communityReplies.id, id));
  if (!reply) throw notFound("Reply");
  if (reply.authorId !== actorId && !(await moderator(db, actorId))) throw forbidden();
  await db.delete(communityReplies).where(eq(communityReplies.id, id));
  return reply.threadId;
}

async function visibleThread(db: DbOrTx, id: string) {
  const [thread] = await db
    .select()
    .from(communityThreads)
    .where(and(eq(communityThreads.id, id), eq(communityThreads.isHidden, false)));
  if (!thread) throw notFound("Discussion");
  return thread;
}

export async function toggleCommunityFollow(db: Db, userId: string, threadId: string) {
  await assertWithinLimit(db, userId, "community");
  await visibleThread(db, threadId);
  const [existing] = await db
    .select()
    .from(communityThreadFollows)
    .where(
      and(eq(communityThreadFollows.threadId, threadId), eq(communityThreadFollows.userId, userId)),
    );
  if (existing)
    await db
      .delete(communityThreadFollows)
      .where(
        and(
          eq(communityThreadFollows.threadId, threadId),
          eq(communityThreadFollows.userId, userId),
        ),
      );
  else await db.insert(communityThreadFollows).values({ threadId, userId }).onConflictDoNothing();
}

export async function toggleCommunityBookmark(db: Db, userId: string, threadId: string) {
  await assertWithinLimit(db, userId, "community");
  await visibleThread(db, threadId);
  const key = and(eq(communityBookmarks.threadId, threadId), eq(communityBookmarks.userId, userId));
  const [existing] = await db.select().from(communityBookmarks).where(key);
  if (existing) await db.delete(communityBookmarks).where(key);
  else await db.insert(communityBookmarks).values({ threadId, userId }).onConflictDoNothing();
}

export async function toggleCommunityHelpful(db: Db, userId: string, threadId: string) {
  await assertWithinLimit(db, userId, "community");
  await assertNotSuspended(db, userId);
  const thread = await visibleThread(db, threadId);
  if (thread.kind !== "guide") throw new CoreError("invalid", "Only guides can be marked helpful.");
  if (thread.authorId === userId)
    throw new CoreError("invalid", "You can't mark your own guide helpful.");
  const key = and(eq(communityHelpful.threadId, threadId), eq(communityHelpful.userId, userId));
  const [existing] = await db.select().from(communityHelpful).where(key);
  if (existing) await db.delete(communityHelpful).where(key);
  else await db.insert(communityHelpful).values({ threadId, userId }).onConflictDoNothing();
}

export async function acceptCommunityReply(
  db: Db,
  actorId: string,
  threadId: string,
  replyId: string,
) {
  await db.transaction(async (tx) => {
    const [thread] = await tx
      .select()
      .from(communityThreads)
      .where(eq(communityThreads.id, threadId))
      .for("update");
    if (!thread || thread.isHidden) throw notFound("Discussion");
    if (thread.authorId !== actorId || thread.kind !== "question") throw forbidden();
    const [reply] = await tx
      .select()
      .from(communityReplies)
      .where(
        and(
          eq(communityReplies.id, replyId),
          eq(communityReplies.threadId, threadId),
          eq(communityReplies.isHidden, false),
        ),
      );
    if (!reply) throw notFound("Reply");
    if (reply.isAccepted) return;
    await tx
      .update(communityReplies)
      .set({ isAccepted: false })
      .where(eq(communityReplies.threadId, threadId));
    await tx
      .update(communityReplies)
      .set({ isAccepted: true })
      .where(eq(communityReplies.id, replyId));
    if (reply.authorId !== actorId)
      await tx
        .insert(communityNotifications)
        .values({ userId: reply.authorId, actorId, threadId, replyId, kind: "accepted" })
        .onConflictDoNothing();
  });
}

export async function reportCommunityContent(
  db: Db,
  reporterId: string,
  threadId: string,
  replyId: string | null,
  raw: unknown,
) {
  const report = parseReport(raw);
  await assertWithinLimit(db, reporterId, "report");
  const thread = await visibleThread(db, threadId);
  let authorId = thread.authorId;
  if (replyId) {
    const [reply] = await db
      .select()
      .from(communityReplies)
      .where(
        and(
          eq(communityReplies.id, replyId),
          eq(communityReplies.threadId, threadId),
          eq(communityReplies.isHidden, false),
        ),
      );
    if (!reply) throw notFound("Reply");
    authorId = reply.authorId;
  }
  if (authorId === reporterId) throw new CoreError("invalid", "You can't report your own content.");
  const [existing] = await db
    .select({ id: communityReports.id })
    .from(communityReports)
    .where(
      and(
        eq(communityReports.reporterId, reporterId),
        eq(communityReports.threadId, threadId),
        replyId ? eq(communityReports.replyId, replyId) : isNull(communityReports.replyId),
        isNull(communityReports.resolvedAt),
      ),
    );
  if (existing) return;
  await db.insert(communityReports).values({ reporterId, threadId, replyId, ...report });
}

/**
 * Community notifications whose thread and reply are still visible (moderators
 * can hide either). Needs `communityThreads` joined and `communityReplies`
 * left-joined on the notification's reply.
 */
export const visibleCommunityNotification = and(
  eq(communityThreads.isHidden, false),
  or(isNull(communityReplies.id), eq(communityReplies.isHidden, false)),
) as SQL;

export async function listCommunityNotifications(db: DbOrTx, userId: string) {
  return db
    .select({
      id: communityNotifications.id,
      kind: communityNotifications.kind,
      threadId: communityNotifications.threadId,
      threadTitle: communityThreads.title,
      hasSpoilers: communityThreads.hasSpoilers,
      actorName: users.name,
      actorHandle: users.handle,
      readAt: communityNotifications.readAt,
      createdAt: communityNotifications.createdAt,
    })
    .from(communityNotifications)
    .innerJoin(communityThreads, eq(communityThreads.id, communityNotifications.threadId))
    .leftJoin(communityReplies, eq(communityReplies.id, communityNotifications.replyId))
    .innerJoin(users, eq(users.id, communityNotifications.actorId))
    .where(and(eq(communityNotifications.userId, userId), visibleCommunityNotification))
    .orderBy(desc(communityNotifications.createdAt))
    .limit(40);
}

export async function markCommunityNotificationsRead(db: Db, userId: string) {
  await db
    .update(communityNotifications)
    .set({ readAt: new Date() })
    .where(and(eq(communityNotifications.userId, userId), isNull(communityNotifications.readAt)));
}

/** Open reports of discussions and replies, oldest first, with what they say and who wrote it. */
export async function listCommunityReports(db: DbOrTx, moderatorId: string) {
  if (!(await moderator(db, moderatorId))) throw forbidden();
  const author = alias(users, "author");
  return db
    .select({
      id: communityReports.id,
      threadId: communityReports.threadId,
      replyId: communityReports.replyId,
      reason: communityReports.reason,
      details: communityReports.details,
      createdAt: communityReports.createdAt,
      reporterHandle: users.handle,
      threadTitle: communityThreads.title,
      author: author.handle,
      body: sql<string>`coalesce(${communityReplies.body}, ${communityThreads.body})`,
    })
    .from(communityReports)
    .innerJoin(users, eq(users.id, communityReports.reporterId))
    .innerJoin(communityThreads, eq(communityThreads.id, communityReports.threadId))
    .leftJoin(communityReplies, eq(communityReplies.id, communityReports.replyId))
    .innerJoin(
      author,
      eq(author.id, sql`coalesce(${communityReplies.authorId}, ${communityThreads.authorId})`),
    )
    .where(isNull(communityReports.resolvedAt))
    .orderBy(asc(communityReports.createdAt))
    .limit(100);
}

/**
 * Dismisses a report, locks its discussion, or hides the discussion or reply, which closes every
 * open report on it and tells its writer why (`note`: in the moderators' own words). Whoever
 * reported it hears the decision.
 */
export async function moderateCommunityReport(
  db: Db,
  moderatorId: string,
  reportId: string,
  action: "dismiss" | "hide" | "lock",
  note: unknown = "",
) {
  if (!(await moderator(db, moderatorId))) throw forbidden();
  await db.transaction(async (tx) => {
    const [report] = await tx
      .select()
      .from(communityReports)
      .where(and(eq(communityReports.id, reportId), isNull(communityReports.resolvedAt)))
      .for("update");
    if (!report) throw notFound("Report");
    const { threadId, replyId, reason } = report;
    const [thread] = await tx
      .select({
        authorId: communityThreads.authorId,
        title: communityThreads.title,
        hasSpoilers: communityThreads.hasSpoilers,
      })
      .from(communityThreads)
      .where(eq(communityThreads.id, threadId));
    const [reply] = replyId
      ? await tx
          .select({ authorId: communityReplies.authorId })
          .from(communityReplies)
          .where(eq(communityReplies.id, replyId))
      : [];
    const authorId = (reply ?? thread)?.authorId;
    if (!thread || !authorId) throw notFound("Report");
    const where = {
      subject: replyId ? ("reply" as const) : ("thread" as const),
      // A spoiler title stays out of the notices too.
      title: thread.hasSpoilers ? null : thread.title,
      path: `/community/${threadId}`,
    };
    const hide = action === "hide";
    let noticeId: string | null = null;
    if (hide) {
      if (replyId)
        await tx
          .update(communityReplies)
          .set({ isHidden: true })
          .where(eq(communityReplies.id, replyId));
      else
        await tx
          .update(communityThreads)
          .set({ isHidden: true })
          .where(eq(communityThreads.id, threadId));
      noticeId = await tellWriter(tx, {
        userId: authorId,
        moderatorId,
        targetId: replyId ?? threadId,
        reason,
        note: parseNote(note, reason),
        ...where,
        // A hidden discussion has no page.
        path: replyId ? where.path : null,
      });
    }
    if (action === "lock")
      await tx
        .update(communityThreads)
        .set({ isLocked: true })
        .where(eq(communityThreads.id, threadId));
    // Hidden, there's nothing left to decide about any report on it.
    const same = and(
      eq(communityReports.threadId, threadId),
      replyId ? eq(communityReports.replyId, replyId) : isNull(communityReports.replyId),
      isNull(communityReports.resolvedAt),
    );
    const closed = await tx
      .update(communityReports)
      .set({ resolvedAt: new Date() })
      .where(hide ? same : eq(communityReports.id, reportId))
      .returning({ reporterId: communityReports.reporterId });
    await tellReporters(tx, moderatorId, closed, {
      ...where,
      authorId,
      path: replyId ? `${where.path}#reply-${replyId}` : where.path,
      outcome: hide ? "hidden" : action === "lock" ? "locked" : "kept",
      noticeId,
    });
  });
}
