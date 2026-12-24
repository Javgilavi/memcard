import type { DbOrTx } from "@memcard/db";
import { follows, users } from "@memcard/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { assertNotBlocked } from "./blocks.ts";
import { CoreError, notFound } from "./errors.ts";
import { assertWithinLimit } from "./limits.ts";
import { notify, withdrawNotification } from "./notifications.ts";
import { assertNotSuspended } from "./standing.ts";

/**
 * `notify` tells the followed player, and `blocks` refuses a follow between
 * players who blocked each other (both off where those tables may not exist
 * yet, e.g. previews without migrations).
 */
export async function follow(
  db: DbOrTx,
  followerId: string,
  followedId: string,
  options: { notify?: boolean; blocks?: boolean } = {},
) {
  if (followerId === followedId) throw new CoreError("invalid", "You can't follow yourself");
  await assertWithinLimit(db, followerId, "follow");
  await assertNotSuspended(db, followerId);
  const [target] = await db.select({ id: users.id }).from(users).where(eq(users.id, followedId));
  if (!target) throw notFound("User");
  await db.transaction(async (tx) => {
    if (options.blocks !== false) {
      // Serialised with blockUser on the followed row, so a block can't land between check and insert.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, followedId)).for("share");
      await assertNotBlocked(tx, followerId, followedId);
    }
    const added = await tx
      .insert(follows)
      .values({ followerId, followedId })
      .onConflictDoNothing()
      .returning({ id: follows.followedId });
    if (added.length && options.notify !== false)
      await notify(tx, { userId: followedId, actorId: followerId, kind: "follow" });
  });
}

export async function unfollow(
  db: DbOrTx,
  followerId: string,
  followedId: string,
  options: { notify?: boolean } = {},
) {
  await assertWithinLimit(db, followerId, "follow");
  await db.transaction(async (tx) => {
    const removed = await tx
      .delete(follows)
      .where(and(eq(follows.followerId, followerId), eq(follows.followedId, followedId)))
      .returning({ id: follows.followedId });
    if (removed.length && options.notify !== false)
      await withdrawNotification(tx, { userId: followedId, actorId: followerId, kind: "follow" });
  });
}

export async function isFollowing(db: DbOrTx, followerId: string, followedId: string) {
  const [row] = await db
    .select({ id: follows.followedId })
    .from(follows)
    .where(and(eq(follows.followerId, followerId), eq(follows.followedId, followedId)));
  return Boolean(row);
}

export async function getFollowCounts(db: DbOrTx, userId: string) {
  const [row] = await db
    .select({
      followers: sql<number>`(select count(*)::int from ${follows} where ${follows.followedId} = ${userId})`,
      following: sql<number>`(select count(*)::int from ${follows} where ${follows.followerId} = ${userId})`,
    })
    .from(users)
    .where(eq(users.id, userId));
  return row ?? { followers: 0, following: 0 };
}

const personColumns = {
  id: users.id,
  handle: users.handle,
  name: users.name,
  image: users.image,
  bio: users.bio,
};

/** People who follow this user, newest first. */
export async function listFollowers(db: DbOrTx, userId: string, limit = 100) {
  return db
    .select(personColumns)
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followerId))
    .where(eq(follows.followedId, userId))
    .orderBy(desc(follows.createdAt))
    .limit(limit);
}

/** People this user follows, newest first. */
export async function listFollowing(db: DbOrTx, userId: string, limit = 100) {
  return db
    .select(personColumns)
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followedId))
    .where(eq(follows.followerId, userId))
    .orderBy(desc(follows.createdAt))
    .limit(limit);
}
