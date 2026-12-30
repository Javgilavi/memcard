import type { DbOrTx } from "@memcard/db";
import { notifications, playedWith, saves, users } from "@memcard/db/schema";
import { and, count, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { notFound } from "./errors.ts";
import { type GameSummary, getGamesInOrder } from "./games.ts";
import { notifyMany } from "./notifications.ts";
import type { PersonBrief } from "./people.ts";
import { notBlocked, type SafetyOptions } from "./safety.ts";
import { assertCanPostPublicly } from "./standing.ts";

/**
 * Who a player says they played a save with. It can be anyone who follows them, or who said so of
 * them first: people who chose to hear from them. Each is told once, and can add the game to their
 * own diary or take their name off. A block takes names off both ways.
 */

/** Filling in years of diary in one evening only tells someone about the first few games. */
const NEWS_A_DAY = 5;
const DAY_MS = 86_400_000;

const person = { id: users.id, handle: users.handle, name: users.name, image: users.image };

/** On the `users` row: whether a player can name them on a save of a game. */
const canBeNamed = (userId: string, gameId: string) => sql`${users.id} in (
  select f.follower_id from follows f where f.followed_id = ${userId}
  union
  select s.user_id from ${playedWith} c join ${saves} s on s.id = c.save_id
   where c.user_id = ${userId} and c.declined_at is null and s.game_id = ${gameId})`;

/** Who a player can name on a save of a game, those they've named the most first. */
export async function listWhoCanBeNamed(
  db: DbOrTx,
  userId: string,
  gameId: string,
  limit = 100,
): Promise<PersonBrief[]> {
  const times = sql<number>`(
    select count(*) from ${playedWith} c join ${saves} s on s.id = c.save_id
     where s.user_id = ${userId} and c.user_id = ${users.id} and c.declined_at is null)`;
  return db
    .select(person)
    .from(users)
    .where(canBeNamed(userId, gameId))
    .orderBy(desc(times), sql`lower(${users.name})`, users.id)
    .limit(limit);
}

/**
 * Writes who played a save with its player, inside the transaction that writes the save: exactly
 * these, except for whoever can't be named or took their name off it before.
 */
export async function setPlayedWith(
  tx: DbOrTx,
  userId: string,
  save: { id: string; gameId: string },
  ids: string[],
  now = new Date(),
) {
  const known = await tx
    .select({ userId: playedWith.userId, declinedAt: playedWith.declinedAt })
    .from(playedWith)
    .where(eq(playedWith.saveId, save.id));
  const gone = known.filter((one) => !one.declinedAt && !ids.includes(one.userId));
  if (gone.length > 0)
    await tx.delete(playedWith).where(
      and(
        eq(playedWith.saveId, save.id),
        inArray(
          playedWith.userId,
          gone.map((one) => one.userId),
        ),
      ),
    );
  const fresh = ids.filter((id) => !known.some((one) => one.userId === id));
  if (fresh.length === 0) return;
  await assertCanPostPublicly(tx, userId);
  // Serialised with blockUser, which takes names off: a block can't land in between.
  await tx
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.id, fresh))
    .orderBy(users.id)
    .for("share");
  const people = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, fresh), canBeNamed(userId, save.gameId)));
  if (people.length === 0) return;
  const named = await tx
    .insert(playedWith)
    .values(people.map(({ id }) => ({ saveId: save.id, userId: id, createdAt: now })))
    .onConflictDoNothing()
    .returning({ id: playedWith.id, userId: playedWith.userId });
  const told = await tx
    .select({ userId: notifications.userId, times: count() })
    .from(notifications)
    .where(
      and(
        eq(notifications.actorId, userId),
        eq(notifications.kind, "played_with"),
        gt(notifications.createdAt, new Date(now.getTime() - DAY_MS)),
      ),
    )
    .groupBy(notifications.userId);
  const enough = new Set(told.filter((one) => one.times >= NEWS_A_DAY).map((one) => one.userId));
  await notifyMany(
    tx,
    named
      .filter((one) => !enough.has(one.userId))
      .map((one) => ({
        userId: one.userId,
        actorId: userId,
        kind: "played_with" as const,
        playedWithId: one.id,
      })),
  );
}

/** Takes a player's name off a save where someone else put it, for good. */
export async function takeNameOff(db: DbOrTx, userId: string, saveId: string, now = new Date()) {
  await db.transaction(async (tx) => {
    const [left] = await tx
      .update(playedWith)
      .set({ declinedAt: now })
      .where(
        and(
          eq(playedWith.saveId, saveId),
          eq(playedWith.userId, userId),
          isNull(playedWith.declinedAt),
        ),
      )
      .returning({ id: playedWith.id });
    if (!left) throw notFound("Save");
    await tx.delete(notifications).where(eq(notifications.playedWithId, left.id));
  });
}

/** Who played each of some saves with its player, by the save's id. */
export async function listPlayedWith(
  db: DbOrTx,
  saveIds: string[],
  { viewerId, safety }: { viewerId?: string | null } & SafetyOptions = {},
): Promise<Map<string, PersonBrief[]>> {
  const bySave = new Map<string, PersonBrief[]>();
  // Previews don't have the table (migration 0039).
  if (safety === false || saveIds.length === 0) return bySave;
  const rows = await db
    .select({ saveId: playedWith.saveId, person })
    .from(playedWith)
    .innerJoin(users, eq(users.id, playedWith.userId))
    .where(
      and(
        inArray(playedWith.saveId, saveIds),
        isNull(playedWith.declinedAt),
        notBlocked(viewerId, users.id),
      ),
    )
    .orderBy(sql`lower(${users.name})`, users.id);
  for (const row of rows) bySave.set(row.saveId, [...(bySave.get(row.saveId) ?? []), row.person]);
  return bySave;
}

/** The games two players played together, as either of them says, the latest first. */
export async function listPlayedTogether(
  db: DbOrTx,
  one: string,
  other: string,
  limit = 24,
): Promise<GameSummary[]> {
  const theirs = alias(saves, "theirs");
  const rows = await db
    .select({ gameId: theirs.gameId })
    .from(playedWith)
    .innerJoin(theirs, eq(theirs.id, playedWith.saveId))
    .where(
      and(
        isNull(playedWith.declinedAt),
        or(
          and(eq(theirs.userId, one), eq(playedWith.userId, other)),
          and(eq(theirs.userId, other), eq(playedWith.userId, one)),
        ),
      ),
    )
    .groupBy(theirs.gameId)
    .orderBy(
      desc(
        sql`max(coalesce(${theirs.finishedOn}, ${theirs.startedOn}, ${theirs.createdAt}::date))`,
      ),
      theirs.gameId,
    )
    .limit(limit);
  return getGamesInOrder(
    db,
    rows.map(({ gameId }) => gameId),
  );
}
