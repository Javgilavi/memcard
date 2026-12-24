import type { DbOrTx } from "@memcard/db";
import { listLikes, lists, reviewLikes, reviews, saves } from "@memcard/db/schema";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { assertNotBlocked } from "./blocks.ts";
import { CoreError, notFound } from "./errors.ts";
import { assertWithinLimit } from "./limits.ts";
import { notify, withdrawNotification } from "./notifications.ts";
import { shelfShown } from "./safety.ts";
import { assertNotSuspended } from "./standing.ts";

/**
 * Likes on written reviews and on shelves. One per person; nobody can like
 * their own. The review's author or the shelf's owner hears about it once.
 */

/** The review's author, with the review locked until the transaction ends so it can't vanish mid-like. */
async function reviewAuthor(db: DbOrTx, saveId: string) {
  const [row] = await db
    .select({ authorId: saves.userId })
    .from(reviews)
    .innerJoin(saves, eq(saves.id, reviews.saveId))
    .where(and(eq(reviews.saveId, saveId), eq(reviews.isHidden, false)))
    .for("share", { of: reviews });
  if (!row) throw notFound("Review");
  return row.authorId;
}

/** Likes a written review and tells its author. Liking it again changes nothing. */
export async function likeReview(db: DbOrTx, userId: string, saveId: string) {
  await assertWithinLimit(db, userId, "like");
  await assertNotSuspended(db, userId);
  await db.transaction(async (tx) => {
    const authorId = await reviewAuthor(tx, saveId);
    if (authorId === userId) throw new CoreError("invalid", "You can't like your own review");
    await assertNotBlocked(tx, userId, authorId);
    const added = await tx
      .insert(reviewLikes)
      .values({ saveId, userId })
      .onConflictDoNothing()
      .returning({ saveId: reviewLikes.saveId });
    if (added.length)
      await notify(tx, { userId: authorId, actorId: userId, kind: "review_like", saveId });
  });
}

export async function unlikeReview(db: DbOrTx, userId: string, saveId: string) {
  await assertWithinLimit(db, userId, "like");
  await db.transaction(async (tx) => {
    const authorId = await reviewAuthor(tx, saveId).catch(() => null);
    // No review: its likes and their notifications are already gone with it.
    if (!authorId) return;
    const removed = await tx
      .delete(reviewLikes)
      .where(and(eq(reviewLikes.saveId, saveId), eq(reviewLikes.userId, userId)))
      .returning({ saveId: reviewLikes.saveId });
    if (removed.length)
      await withdrawNotification(tx, {
        userId: authorId,
        actorId: userId,
        kind: "review_like",
        saveId,
      });
  });
}

/** The shelf's owner, with the shelf locked until the transaction ends. */
async function shelfOwner(db: DbOrTx, listId: string) {
  if (!z.uuid().safeParse(listId).success) throw notFound("Shelf");
  const [row] = await db
    .select({ ownerId: lists.userId })
    .from(lists)
    .where(and(eq(lists.id, listId), shelfShown))
    .for("share");
  if (!row) throw notFound("Shelf");
  return row.ownerId;
}

/** Likes a shelf and tells its owner. Liking it again changes nothing. */
export async function likeList(db: DbOrTx, userId: string, listId: string) {
  await assertWithinLimit(db, userId, "like");
  await assertNotSuspended(db, userId);
  await db.transaction(async (tx) => {
    const ownerId = await shelfOwner(tx, listId);
    if (ownerId === userId) throw new CoreError("invalid", "You can't like your own shelf");
    await assertNotBlocked(tx, userId, ownerId);
    const added = await tx
      .insert(listLikes)
      .values({ listId, userId })
      .onConflictDoNothing()
      .returning({ listId: listLikes.listId });
    if (added.length)
      await notify(tx, { userId: ownerId, actorId: userId, kind: "shelf_like", listId });
  });
}

export async function unlikeList(db: DbOrTx, userId: string, listId: string) {
  await assertWithinLimit(db, userId, "like");
  await db.transaction(async (tx) => {
    const ownerId = await shelfOwner(tx, listId).catch(() => null);
    // No shelf: its likes and their notifications are already gone with it.
    if (!ownerId) return;
    const removed = await tx
      .delete(listLikes)
      .where(and(eq(listLikes.listId, listId), eq(listLikes.userId, userId)))
      .returning({ listId: listLikes.listId });
    if (removed.length)
      await withdrawNotification(tx, {
        userId: ownerId,
        actorId: userId,
        kind: "shelf_like",
        listId,
      });
  });
}

export interface Likes {
  count: number;
  /** Whether the viewer has liked it. */
  liked: boolean;
}

/** Like counts for a set of reviews (and the viewer's own likes) in one query. Reviews without likes are absent. */
export async function getReviewLikes(
  db: DbOrTx,
  saveIds: string[],
  viewerId?: string | null,
): Promise<Map<string, Likes>> {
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

/** A shelf's like count, and whether the viewer is one of them. */
export async function getListLikes(
  db: DbOrTx,
  listId: string,
  viewerId?: string | null,
): Promise<Likes> {
  const [row] = await db
    .select({
      count: count(),
      liked: viewerId
        ? sql<boolean | null>`bool_or(${listLikes.userId} = ${viewerId})`
        : sql<boolean>`false`,
    })
    .from(listLikes)
    .where(eq(listLikes.listId, listId));
  return { count: row?.count ?? 0, liked: Boolean(row?.liked) };
}
