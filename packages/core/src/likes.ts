import type { DbOrTx } from "@memcard/db";
import { reviewLikes, reviews, saves } from "@memcard/db/schema";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { CoreError, notFound } from "./errors.ts";
import { notify, withdrawNotification } from "./notifications.ts";

async function reviewAuthor(db: DbOrTx, saveId: string) {
  const [row] = await db
    .select({ authorId: saves.userId })
    .from(reviews)
    .innerJoin(saves, eq(saves.id, reviews.saveId))
    .where(eq(reviews.saveId, saveId));
  if (!row) throw notFound("Review");
  return row.authorId;
}

/** Likes a written review and tells its author. Liking it again changes nothing. */
export async function likeReview(db: DbOrTx, userId: string, saveId: string) {
  const authorId = await reviewAuthor(db, saveId);
  if (authorId === userId) throw new CoreError("invalid", "You can't like your own review");
  const added = await db
    .insert(reviewLikes)
    .values({ saveId, userId })
    .onConflictDoNothing()
    .returning({ saveId: reviewLikes.saveId });
  if (added.length)
    await notify(db, { userId: authorId, actorId: userId, kind: "review_like", saveId });
}

export async function unlikeReview(db: DbOrTx, userId: string, saveId: string) {
  const removed = await db
    .delete(reviewLikes)
    .where(and(eq(reviewLikes.saveId, saveId), eq(reviewLikes.userId, userId)))
    .returning({ saveId: reviewLikes.saveId });
  if (!removed.length) return;
  const authorId = await reviewAuthor(db, saveId).catch(() => null);
  if (authorId)
    await withdrawNotification(db, {
      userId: authorId,
      actorId: userId,
      kind: "review_like",
      saveId,
    });
}

export interface ReviewLikes {
  count: number;
  /** Whether the viewer has liked it. */
  liked: boolean;
}

/** Like counts for a set of reviews (and the viewer's own likes) in one query. Reviews without likes are absent. */
export async function getReviewLikes(
  db: DbOrTx,
  saveIds: string[],
  viewerId?: string | null,
): Promise<Map<string, ReviewLikes>> {
  if (saveIds.length === 0) return new Map();
  const rows = await db
    .select({
      saveId: reviewLikes.saveId,
      count: count(),
      liked: viewerId
        ? sql<boolean>`bool_or(${reviewLikes.userId} = ${viewerId})`
        : sql<boolean>`false`,
    })
    .from(reviewLikes)
    .where(inArray(reviewLikes.saveId, [...new Set(saveIds)]))
    .groupBy(reviewLikes.saveId);
  return new Map(rows.map((r) => [r.saveId, { count: r.count, liked: Boolean(r.liked) }]));
}
