import type { DbOrTx } from "@memcard/db";
import {
  communityNotifications,
  follows,
  notifications,
  playedWith,
  recommendations,
  saves,
  userBlocks,
  users,
} from "@memcard/db/schema";
import { type AnyColumn, and, asc, desc, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import { CoreError, notFound } from "./errors.ts";
import { assertWithinLimit } from "./limits.ts";

/**
 * Blocking. Either direction stops the two players following each other,
 * liking or commenting on each other's reviews and replying in each other's
 * discussions, and keeps each one's reviews and comments out of the other's
 * feed, game pages and comment threads. Blocks are private: nothing tells the
 * blocked player, and only the blocker can list them.
 */

/**
 * A condition that's true when `viewerId` and the user in `otherUser` haven't
 * blocked each other, in either direction. Nothing to check without a viewer.
 * `otherUser` must be table-qualified (a column of an outer query).
 */
export function notBlockedWith(viewerId: string | null | undefined, otherUser: AnyColumn | SQL) {
  if (!viewerId) return undefined;
  return sql`not exists (select 1 from ${userBlocks} b
    where (b.blocker_id = ${viewerId} and b.blocked_id = ${otherUser})
       or (b.blocker_id = ${otherUser} and b.blocked_id = ${viewerId}))`;
}

/** Whether either of the two has blocked the other. */
export async function isBlockedEitherWay(db: DbOrTx, a: string, b: string) {
  if (a === b) return false;
  const [row] = await db
    .select({ id: userBlocks.blockerId })
    .from(userBlocks)
    .where(
      or(
        and(eq(userBlocks.blockerId, a), eq(userBlocks.blockedId, b)),
        and(eq(userBlocks.blockerId, b), eq(userBlocks.blockedId, a)),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** Throws when the two have blocked each other, for anything one does to the other. */
export async function assertNotBlocked(db: DbOrTx, actorId: string, otherId: string) {
  // Worded the same either way, so the blocked player can't tell they were blocked.
  if (await isBlockedEitherWay(db, actorId, otherId))
    throw new CoreError("forbidden", "You can't do that with this player.");
}

/** Whether `blockerId` has blocked `blockedId` (only the blocker may ask: their profile button). */
export async function hasBlocked(db: DbOrTx, blockerId: string, blockedId: string) {
  const [row] = await db
    .select({ id: userBlocks.blockerId })
    .from(userBlocks)
    .where(and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)));
  return Boolean(row);
}

/**
 * Blocks a player: removes follows between the two either way, their names from
 * each other's saves, and the notifications each sent the other. Blocking twice
 * changes nothing.
 */
export async function blockUser(db: DbOrTx, blockerId: string, blockedId: string) {
  if (blockerId === blockedId) throw new CoreError("invalid", "You can't block yourself.");
  await assertWithinLimit(db, blockerId, "block");
  await db.transaction(async (tx) => {
    // Both players locked (in a fixed order), so a follow either way waits for the block.
    const locked = await tx
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, [blockerId, blockedId]))
      .orderBy(asc(users.id))
      // Not plain "update": that would also wait on (and deadlock with) a follow's foreign-key checks.
      .for("no key update");
    if (!locked.some((user) => user.id === blockedId)) throw notFound("User");
    await tx.insert(userBlocks).values({ blockerId, blockedId }).onConflictDoNothing();
    const between = (a: AnyColumn, b: AnyColumn | SQL) =>
      or(
        and(sql`${a} = ${blockerId}`, sql`${b} = ${blockedId}`),
        and(sql`${a} = ${blockedId}`, sql`${b} = ${blockerId}`),
      );
    await tx.delete(follows).where(between(follows.followerId, follows.followedId));
    await tx.delete(notifications).where(between(notifications.userId, notifications.actorId));
    await tx.delete(recommendations).where(between(recommendations.fromId, recommendations.toId));
    const saver = sql`(select s.user_id from ${saves} s where s.id = ${playedWith.saveId})`;
    await tx.delete(playedWith).where(between(playedWith.userId, saver));
    await tx
      .delete(communityNotifications)
      .where(between(communityNotifications.userId, communityNotifications.actorId));
  });
}

/** Unblocks. Follows removed by the block don't come back. */
export async function unblockUser(db: DbOrTx, blockerId: string, blockedId: string) {
  await db
    .delete(userBlocks)
    .where(and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)));
}

/** The people a player blocked, newest first, for their settings. */
export async function listBlockedUsers(db: DbOrTx, blockerId: string) {
  return db
    .select({
      id: users.id,
      handle: users.handle,
      name: users.name,
      image: users.image,
      since: userBlocks.createdAt,
    })
    .from(userBlocks)
    .innerJoin(users, eq(users.id, userBlocks.blockedId))
    .where(eq(userBlocks.blockerId, blockerId))
    .orderBy(desc(userBlocks.createdAt));
}

export type BlockedUser = Awaited<ReturnType<typeof listBlockedUsers>>[number];
