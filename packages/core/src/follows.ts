import type { DbOrTx } from "@memcard/db";
import { follows, users } from "@memcard/db/schema";
import { and, count, desc, eq } from "drizzle-orm";
import { CoreError, notFound } from "./errors.ts";

export async function follow(db: DbOrTx, followerId: string, followedId: string) {
  if (followerId === followedId) throw new CoreError("invalid", "You can't follow yourself");
  const [target] = await db.select({ id: users.id }).from(users).where(eq(users.id, followedId));
  if (!target) throw notFound("User");
  await db.insert(follows).values({ followerId, followedId }).onConflictDoNothing();
}

export async function unfollow(db: DbOrTx, followerId: string, followedId: string) {
  await db
    .delete(follows)
    .where(and(eq(follows.followerId, followerId), eq(follows.followedId, followedId)));
}

export async function isFollowing(db: DbOrTx, followerId: string, followedId: string) {
  const [row] = await db
    .select({ id: follows.followedId })
    .from(follows)
    .where(and(eq(follows.followerId, followerId), eq(follows.followedId, followedId)));
  return Boolean(row);
}

export async function getFollowCounts(db: DbOrTx, userId: string) {
  const [[followers], [following]] = await Promise.all([
    db.select({ n: count() }).from(follows).where(eq(follows.followedId, userId)),
    db.select({ n: count() }).from(follows).where(eq(follows.followerId, userId)),
  ]);
  return { followers: followers?.n ?? 0, following: following?.n ?? 0 };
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
