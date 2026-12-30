import type { DbOrTx } from "@memcard/db";
import {
  games,
  lists,
  notifications,
  reviewCommentReports,
  reviewComments,
  reviews,
  saves,
  users,
} from "@memcard/db/schema";
import { and, asc, count, desc, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { assertNotBlocked, notBlockedWith } from "./blocks.ts";
import { isCommunityModerator } from "./community.ts";
import { CoreError, forbidden, isCoreError, notFound } from "./errors.ts";
import { assertWithinLimit, sentAgainSince } from "./limits.ts";
import { tellReporters, tellWriter } from "./notices.ts";
import { notify } from "./notifications.ts";
import { parseNote, parseReport } from "./reasons.ts";
import { shelfNameFor, shelfShown } from "./safety.ts";
import { assertCanPostPublicly } from "./standing.ts";
import { parse } from "./validation.ts";

/**
 * Comments under written reviews and under shelves. Whoever the review or
 * shelf belongs to hears about each one; when they answer, everyone who
 * commented before hears about that. Anyone signed in can report a comment;
 * moderators hide reported ones (and its writer is told why), and an owner can
 * remove any comment under their review or shelf. Players who blocked each
 * other can't comment on each other's, and don't see each other's comments.
 */
export const COMMENT_MAX = 2_000;
export const COMMENTS_PER_HOUR = 30;

const commentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Write something first")
    .max(COMMENT_MAX, `Keep it under ${COMMENT_MAX.toLocaleString("en")} characters`),
  hasSpoilers: z.boolean().default(false),
});
export type CommentInput = z.input<typeof commentSchema>;

/** What a comment is under: a written review (by its save) or a shelf. */
export type CommentSubject = { saveId: string } | { listId: string };

const isId = (id: string) => z.uuid().safeParse(id).success;

const isUnder = (subject: CommentSubject) =>
  "saveId" in subject
    ? eq(reviewComments.saveId, subject.saveId)
    : eq(reviewComments.listId, subject.listId);

/** Whose review or shelf it is, with it locked until the transaction ends so it can't vanish mid-comment. */
async function lockSubject(tx: DbOrTx, subject: CommentSubject) {
  if ("saveId" in subject) {
    if (!isId(subject.saveId)) throw notFound("Review");
    const [review] = await tx
      .select({ ownerId: saves.userId })
      .from(reviews)
      .innerJoin(saves, eq(saves.id, reviews.saveId))
      .where(and(eq(reviews.saveId, subject.saveId), eq(reviews.isHidden, false)))
      .for("share", { of: reviews });
    if (!review) throw notFound("Review");
    return review.ownerId;
  }
  if (!isId(subject.listId)) throw notFound("Shelf");
  const [shelf] = await tx
    .select({ ownerId: lists.userId })
    .from(lists)
    .where(and(eq(lists.id, subject.listId), shelfShown))
    .for("share");
  if (!shelf) throw notFound("Shelf");
  return shelf.ownerId;
}

async function findComment(db: DbOrTx, commentId: string) {
  if (!isId(commentId)) throw notFound("Comment");
  const [comment] = await db
    .select({
      authorId: reviewComments.authorId,
      isHidden: reviewComments.isHidden,
      ownerId: sql<string>`coalesce(${saves.userId}, ${lists.userId})`,
    })
    .from(reviewComments)
    .leftJoin(saves, eq(saves.id, reviewComments.saveId))
    .leftJoin(lists, eq(lists.id, reviewComments.listId))
    .where(eq(reviewComments.id, commentId));
  if (!comment) throw notFound("Comment");
  return comment;
}

export async function addComment(
  db: DbOrTx,
  userId: string,
  subject: CommentSubject,
  raw: CommentInput,
) {
  const input = parse(commentSchema, raw);
  await assertCanPostPublicly(db, userId);
  return db.transaction(async (tx) => {
    // One comment at a time per writer, so parallel sends can't slip past the hourly limit.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`comments:${userId}`}))`);
    const [recent] = await tx
      .select({ n: count() })
      .from(reviewComments)
      .where(
        and(
          eq(reviewComments.authorId, userId),
          gte(reviewComments.createdAt, new Date(Date.now() - 3_600_000)),
        ),
      );
    if ((recent?.n ?? 0) >= COMMENTS_PER_HOUR)
      throw new CoreError("invalid", `You can write ${COMMENTS_PER_HOUR} comments an hour.`);
    const ownerId = await lockSubject(tx, subject);
    await assertNotBlocked(tx, userId, ownerId);
    const [before] = await tx
      .select()
      .from(reviewComments)
      .where(
        and(
          isUnder(subject),
          eq(reviewComments.authorId, userId),
          eq(reviewComments.body, input.body),
          eq(reviewComments.isHidden, false),
          gte(reviewComments.createdAt, sentAgainSince()),
        ),
      );
    if (before) return before;
    const [comment] = await tx
      .insert(reviewComments)
      .values({ ...subject, authorId: userId, ...input })
      .returning();
    if (!comment) throw new Error("Comment was not created");
    const event = { actorId: userId, ...subject, commentId: comment.id };
    const onReview = "saveId" in subject;
    if (userId !== ownerId) {
      const kind = onReview ? "review_comment" : "shelf_comment";
      await notify(tx, { ...event, userId: ownerId, kind });
    } else {
      const kind = onReview ? "comment_reply" : "shelf_comment_reply";
      // The owner answering: tell everyone who commented before, but only one unread
      // answer each, however many the owner writes, so a busy thread can't flood them.
      const earlier = await tx
        .selectDistinct({ authorId: reviewComments.authorId })
        .from(reviewComments)
        .where(
          and(
            isUnder(subject),
            ne(reviewComments.authorId, userId),
            eq(reviewComments.isHidden, false),
            notBlockedWith(userId, reviewComments.authorId),
            sql`not exists (select 1 from ${notifications} n
              where n.user_id = ${reviewComments.authorId} and n.actor_id = ${userId}
                and n.kind = ${kind} and n.read_at is null
                and ${onReview ? sql`n.save_id = ${subject.saveId}` : sql`n.list_id = ${subject.listId}`})`,
          ),
        );
      for (const { authorId } of earlier) await notify(tx, { ...event, userId: authorId, kind });
    }
    return comment;
  });
}

export async function editComment(
  db: DbOrTx,
  userId: string,
  commentId: string,
  raw: CommentInput,
) {
  const input = parse(commentSchema, raw);
  if (!isId(commentId)) throw notFound("Comment");
  await assertCanPostPublicly(db, userId);
  // One statement: a comment hidden a moment ago can't be edited any more.
  const edited = await db
    .update(reviewComments)
    .set(input)
    .where(
      and(
        eq(reviewComments.id, commentId),
        eq(reviewComments.authorId, userId),
        eq(reviewComments.isHidden, false),
      ),
    )
    .returning({ id: reviewComments.id });
  if (edited.length > 0) return;
  const comment = await findComment(db, commentId);
  if (comment.isHidden) throw notFound("Comment");
  throw forbidden();
}

/** Its writer, whoever the review or shelf belongs to, or a moderator can remove a comment. Gone already: nothing to do. */
export async function deleteComment(db: DbOrTx, userId: string, commentId: string) {
  let comment: Awaited<ReturnType<typeof findComment>>;
  try {
    comment = await findComment(db, commentId);
  } catch (error) {
    if (isCoreError(error) && error.code === "not_found") return;
    throw error;
  }
  const allowed =
    comment.authorId === userId ||
    comment.ownerId === userId ||
    (await isCommunityModerator(db, userId));
  if (!allowed) throw forbidden();
  await db.delete(reviewComments).where(eq(reviewComments.id, commentId));
}

/**
 * The visible comments under a review or shelf in the order they were written,
 * with their authors: the newest `limit` of them, so a new comment always
 * shows. Comments by someone the viewer blocked, or who blocked them, are left out.
 */
export async function listComments(
  db: DbOrTx,
  subject: CommentSubject,
  options: { viewerId?: string | null; limit?: number } = {},
) {
  const limit = options.limit ?? 200;
  if (!isId("saveId" in subject ? subject.saveId : subject.listId)) return [];
  const newest = await db
    .select({
      id: reviewComments.id,
      body: reviewComments.body,
      hasSpoilers: reviewComments.hasSpoilers,
      createdAt: reviewComments.createdAt,
      updatedAt: reviewComments.updatedAt,
      author: { id: users.id, handle: users.handle, name: users.name, image: users.image },
    })
    .from(reviewComments)
    .innerJoin(users, eq(users.id, reviewComments.authorId))
    .where(
      and(
        isUnder(subject),
        eq(reviewComments.isHidden, false),
        notBlockedWith(options.viewerId, reviewComments.authorId),
      ),
    )
    .orderBy(desc(reviewComments.createdAt), desc(reviewComments.id))
    .limit(limit);
  return newest.reverse();
}

export type Comment = Awaited<ReturnType<typeof listComments>>[number];

/** Visible comment counts for a set of reviews or shelves, in one query. Those without comments are absent. */
export async function getCommentCounts(
  db: DbOrTx,
  subjects: { saveIds: string[] } | { listIds: string[] },
) {
  const [column, ids] =
    "saveIds" in subjects
      ? [reviewComments.saveId, subjects.saveIds]
      : [reviewComments.listId, subjects.listIds];
  if (ids.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ id: sql<string>`${column}`, n: count() })
    .from(reviewComments)
    .where(and(inArray(column, [...new Set(ids)]), eq(reviewComments.isHidden, false)))
    .groupBy(column);
  return new Map(rows.map((row) => [row.id, row.n]));
}

/** Reports a comment for moderators. Reporting your own, or the same one twice, does nothing new. */
export async function reportComment(
  db: DbOrTx,
  reporterId: string,
  commentId: string,
  raw: unknown,
) {
  const report = parseReport(raw);
  if (!isId(commentId)) throw notFound("Comment");
  await assertWithinLimit(db, reporterId, "report");
  await db.transaction(async (tx) => {
    // Locked, so it can't be hidden or deleted mid-report, and two reports at once count once.
    const [comment] = await tx
      .select({
        authorId: reviewComments.authorId,
        isHidden: reviewComments.isHidden,
        body: reviewComments.body,
      })
      .from(reviewComments)
      .where(eq(reviewComments.id, commentId))
      .for("update");
    if (!comment || comment.isHidden) throw notFound("Comment");
    if (comment.authorId === reporterId)
      throw new CoreError("invalid", "You can't report your own comment.");
    const [open] = await tx
      .select({ id: reviewCommentReports.id })
      .from(reviewCommentReports)
      .where(
        and(
          eq(reviewCommentReports.reporterId, reporterId),
          eq(reviewCommentReports.commentId, commentId),
          isNull(reviewCommentReports.resolvedAt),
        ),
      );
    if (!open)
      await tx
        .insert(reviewCommentReports)
        .values({ reporterId, commentId, ...report, reportedBody: comment.body });
  });
}

/** Open comment reports, oldest first, for moderators. */
export async function listCommentReports(db: DbOrTx, moderatorId: string) {
  if (!(await isCommunityModerator(db, moderatorId))) throw forbidden();
  const owner = alias(users, "owner");
  const author = alias(users, "author");
  return db
    .select({
      id: reviewCommentReports.id,
      reason: reviewCommentReports.reason,
      details: reviewCommentReports.details,
      createdAt: reviewCommentReports.createdAt,
      reporterHandle: users.handle,
      commentId: reviewComments.id,
      body: reviewComments.body,
      reportedBody: reviewCommentReports.reportedBody,
      /** The review it's under, or the shelf: the other's fields are null. */
      saveId: reviewComments.saveId,
      game: games.title,
      listId: reviewComments.listId,
      /** Null too when the shelf is private now. */
      shelf: shelfNameFor(moderatorId),
      shelfOwner: owner.handle,
      author: author.handle,
    })
    .from(reviewCommentReports)
    .innerJoin(users, eq(users.id, reviewCommentReports.reporterId))
    .innerJoin(reviewComments, eq(reviewComments.id, reviewCommentReports.commentId))
    .innerJoin(author, eq(author.id, reviewComments.authorId))
    .leftJoin(saves, eq(saves.id, reviewComments.saveId))
    .leftJoin(games, eq(games.id, saves.gameId))
    .leftJoin(lists, eq(lists.id, reviewComments.listId))
    .leftJoin(owner, eq(owner.id, lists.userId))
    .where(isNull(reviewCommentReports.resolvedAt))
    .orderBy(asc(reviewCommentReports.createdAt))
    .limit(100);
}

/** Who wrote a comment and what it's under, for its notices: the game or the shelf, and where to find it. */
async function whereItIs(tx: DbOrTx, commentId: string) {
  const [row] = await tx
    .select({
      authorId: reviewComments.authorId,
      saveId: reviewComments.saveId,
      game: games.title,
      listId: reviewComments.listId,
      shelf: shelfNameFor(reviewComments.authorId),
      isPrivate: lists.isPrivate,
      owner: users.handle,
    })
    .from(reviewComments)
    .leftJoin(saves, eq(saves.id, reviewComments.saveId))
    .leftJoin(games, eq(games.id, saves.gameId))
    .leftJoin(lists, eq(lists.id, reviewComments.listId))
    .leftJoin(users, eq(users.id, lists.userId))
    .where(eq(reviewComments.id, commentId));
  if (!row) throw notFound("Comment");
  const { authorId } = row;
  if (!row.listId)
    return {
      authorId,
      subject: "comment" as const,
      title: row.game,
      titleForOthers: row.game,
      path: `/saves/${row.saveId}#comments`,
    };
  return {
    authorId,
    subject: "shelf_comment" as const,
    title: row.shelf,
    /** Its writer may be the shelf's owner, who still sees the name of a private one. */
    titleForOthers: row.isPrivate ? null : row.shelf,
    path: `/u/${encodeURIComponent(row.owner ?? "")}/shelves/${row.listId}#comments`,
  };
}

/**
 * Dismisses a report, or hides its comment, which closes every open report on it and tells its
 * writer why (`note`: in the moderators' own words). Whoever reported it hears the decision.
 */
export async function moderateCommentReport(
  db: DbOrTx,
  moderatorId: string,
  reportId: string,
  action: "dismiss" | "hide",
  note: unknown = "",
) {
  if (!(await isCommunityModerator(db, moderatorId))) throw forbidden();
  if (!isId(reportId)) throw notFound("Report");
  await db.transaction(async (tx) => {
    const [report] = await tx
      .select()
      .from(reviewCommentReports)
      .where(and(eq(reviewCommentReports.id, reportId), isNull(reviewCommentReports.resolvedAt)))
      .for("update");
    if (!report) throw notFound("Report");
    const hide = action === "hide";
    const { commentId, reason } = report;
    const { authorId, titleForOthers, ...where } = await whereItIs(tx, commentId);
    let noticeId: string | null = null;
    if (hide) {
      await tx
        .update(reviewComments)
        .set({ isHidden: true })
        .where(eq(reviewComments.id, commentId));
      noticeId = await tellWriter(tx, {
        userId: authorId,
        moderatorId,
        targetId: commentId,
        reason,
        note: parseNote(note, reason),
        ...where,
      });
    }
    const closed = await tx
      .update(reviewCommentReports)
      .set({ resolvedAt: new Date() })
      .where(
        hide
          ? and(
              eq(reviewCommentReports.commentId, commentId),
              isNull(reviewCommentReports.resolvedAt),
            )
          : eq(reviewCommentReports.id, reportId),
      )
      .returning({ reporterId: reviewCommentReports.reporterId });
    await tellReporters(tx, moderatorId, closed, {
      ...where,
      authorId,
      title: titleForOthers,
      outcome: hide ? "hidden" : "kept",
      noticeId,
    });
  });
}
