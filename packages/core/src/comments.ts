import type { DbOrTx } from "@memcard/db";
import {
  games,
  notifications,
  reviewCommentReports,
  reviewComments,
  reviews,
  saves,
  users,
} from "@memcard/db/schema";
import { and, asc, count, desc, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { assertNotBlocked, notBlockedWith } from "./blocks.ts";
import { isCommunityModerator } from "./community.ts";
import { assertCanPostPublicly } from "./email-verification.ts";
import { CoreError, forbidden, isCoreError, notFound } from "./errors.ts";
import { assertWithinLimit } from "./limits.ts";
import { tellWriter } from "./notices.ts";
import { notify } from "./notifications.ts";
import { parse } from "./validation.ts";

/**
 * Comments under written reviews. The review's author hears about each one;
 * when the author answers, everyone who commented before hears about that.
 * Anyone signed in can report a comment; moderators hide reported ones (and
 * its writer is told why), and a review's author can remove any comment under
 * their review. Players who blocked each other can't comment on each other's
 * reviews, and don't see each other's comments.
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

const reasonSchema = z.enum(["spam", "harassment", "spoiler", "other"]);
const isId = (id: string) => z.uuid().safeParse(id).success;

/** The review's author, with the review locked until the transaction ends so it can't vanish mid-comment. */
async function lockReview(tx: DbOrTx, saveId: string) {
  if (!isId(saveId)) throw notFound("Review");
  const [row] = await tx
    .select({ authorId: saves.userId })
    .from(reviews)
    .innerJoin(saves, eq(saves.id, reviews.saveId))
    .where(and(eq(reviews.saveId, saveId), eq(reviews.isHidden, false)))
    .for("share", { of: reviews });
  if (!row) throw notFound("Review");
  return row.authorId;
}

async function findComment(db: DbOrTx, commentId: string) {
  if (!isId(commentId)) throw notFound("Comment");
  const [comment] = await db
    .select({
      id: reviewComments.id,
      saveId: reviewComments.saveId,
      authorId: reviewComments.authorId,
      isHidden: reviewComments.isHidden,
      reviewAuthorId: saves.userId,
    })
    .from(reviewComments)
    .innerJoin(saves, eq(saves.id, reviewComments.saveId))
    .where(eq(reviewComments.id, commentId));
  if (!comment) throw notFound("Comment");
  return comment;
}

export async function addComment(db: DbOrTx, userId: string, saveId: string, raw: CommentInput) {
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
    const reviewAuthorId = await lockReview(tx, saveId);
    await assertNotBlocked(tx, userId, reviewAuthorId);
    const [comment] = await tx
      .insert(reviewComments)
      .values({ saveId, authorId: userId, ...input })
      .returning();
    if (!comment) throw new Error("Comment was not created");
    const event = { actorId: userId, saveId, commentId: comment.id };
    if (userId !== reviewAuthorId) {
      await notify(tx, { ...event, userId: reviewAuthorId, kind: "review_comment" });
    } else {
      // The author answering: tell everyone who commented before, but only one unread
      // answer each, however many the author writes, so a busy thread can't flood them.
      const earlier = await tx
        .selectDistinct({ authorId: reviewComments.authorId })
        .from(reviewComments)
        .where(
          and(
            eq(reviewComments.saveId, saveId),
            ne(reviewComments.authorId, userId),
            eq(reviewComments.isHidden, false),
            notBlockedWith(userId, reviewComments.authorId),
            sql`not exists (select 1 from ${notifications} n
              where n.user_id = ${reviewComments.authorId} and n.actor_id = ${userId}
                and n.kind = 'comment_reply' and n.save_id = ${saveId} and n.read_at is null)`,
          ),
        );
      for (const { authorId } of earlier)
        await notify(tx, { ...event, userId: authorId, kind: "comment_reply" });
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

/** Its author, the review's author or a moderator can remove a comment. Gone already: nothing to do. */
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
    comment.reviewAuthorId === userId ||
    (await isCommunityModerator(db, userId));
  if (!allowed) throw forbidden();
  await db.delete(reviewComments).where(eq(reviewComments.id, commentId));
}

/**
 * A review's visible comments in the order they were written, with their
 * authors: the newest `limit` of them, so a new comment always shows. Comments
 * by someone the viewer blocked, or who blocked them, are left out.
 */
export async function listComments(
  db: DbOrTx,
  saveId: string,
  options: { viewerId?: string | null; limit?: number } = {},
) {
  const limit = options.limit ?? 200;
  if (!isId(saveId)) return [];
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
        eq(reviewComments.saveId, saveId),
        eq(reviewComments.isHidden, false),
        notBlockedWith(options.viewerId, reviewComments.authorId),
      ),
    )
    .orderBy(desc(reviewComments.createdAt), desc(reviewComments.id))
    .limit(limit);
  return newest.reverse();
}

export type ReviewComment = Awaited<ReturnType<typeof listComments>>[number];

/** Visible comment counts for a set of reviews, in one query. Reviews without comments are absent. */
export async function getCommentCounts(db: DbOrTx, saveIds: string[]) {
  if (saveIds.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ saveId: reviewComments.saveId, n: count() })
    .from(reviewComments)
    .where(
      and(
        inArray(reviewComments.saveId, [...new Set(saveIds)]),
        eq(reviewComments.isHidden, false),
      ),
    )
    .groupBy(reviewComments.saveId);
  return new Map(rows.map((row) => [row.saveId, row.n]));
}

/** Reports a comment for moderators. Reporting your own, or the same one twice, does nothing new. */
export async function reportComment(
  db: DbOrTx,
  reporterId: string,
  commentId: string,
  rawReason: unknown,
) {
  const reason = parse(reasonSchema, rawReason);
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
        .values({ reporterId, commentId, reason, reportedBody: comment.body });
  });
}

/** Open comment reports, oldest first, for moderators. */
export async function listCommentReports(db: DbOrTx, moderatorId: string) {
  if (!(await isCommunityModerator(db, moderatorId))) throw forbidden();
  return db
    .select({
      id: reviewCommentReports.id,
      reason: reviewCommentReports.reason,
      createdAt: reviewCommentReports.createdAt,
      reporterHandle: users.handle,
      commentId: reviewComments.id,
      body: reviewComments.body,
      reportedBody: reviewCommentReports.reportedBody,
      saveId: reviewComments.saveId,
      game: games.title,
    })
    .from(reviewCommentReports)
    .innerJoin(users, eq(users.id, reviewCommentReports.reporterId))
    .innerJoin(reviewComments, eq(reviewComments.id, reviewCommentReports.commentId))
    .innerJoin(saves, eq(saves.id, reviewComments.saveId))
    .innerJoin(games, eq(games.id, saves.gameId))
    .where(isNull(reviewCommentReports.resolvedAt))
    .orderBy(asc(reviewCommentReports.createdAt))
    .limit(100);
}

/** Dismisses a report, or hides its comment (which closes every open report on it and tells its writer why). */
export async function moderateCommentReport(
  db: DbOrTx,
  moderatorId: string,
  reportId: string,
  action: "dismiss" | "hide",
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
    const now = new Date();
    if (action === "hide") {
      const [hidden] = await tx
        .update(reviewComments)
        .set({ isHidden: true })
        .where(eq(reviewComments.id, report.commentId))
        .returning({ authorId: reviewComments.authorId, saveId: reviewComments.saveId });
      const [review] = hidden
        ? await tx
            .select({ game: games.title })
            .from(saves)
            .innerJoin(games, eq(games.id, saves.gameId))
            .where(eq(saves.id, hidden.saveId))
        : [];
      if (hidden)
        await tellWriter(tx, {
          userId: hidden.authorId,
          subject: "comment",
          reason: report.reason,
          title: review?.game ?? null,
          path: `/saves/${hidden.saveId}#comments`,
        });
      await tx
        .update(reviewCommentReports)
        .set({ resolvedAt: now })
        .where(
          and(
            eq(reviewCommentReports.commentId, report.commentId),
            isNull(reviewCommentReports.resolvedAt),
          ),
        );
    } else {
      await tx
        .update(reviewCommentReports)
        .set({ resolvedAt: now })
        .where(eq(reviewCommentReports.id, reportId));
    }
  });
}
