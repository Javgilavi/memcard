import type { DbOrTx } from "@memcard/db";
import {
  follows,
  games,
  libraryEntries,
  notifications,
  playSessions,
  recommendations,
  saves,
  users,
} from "@memcard/db/schema";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { listed } from "./browse.ts";
import { notFound } from "./errors.ts";
import { type GameSummary, getGamesByIds } from "./games.ts";
import { assertWithinLimit } from "./limits.ts";
import { notifyMany } from "./notifications.ts";
import { type PersonBrief, personId } from "./people.ts";
import type { SafetyOptions } from "./safety.ts";
import { assertCanPostPublicly } from "./standing.ts";
import { isNewTo } from "./suggestions.ts";
import { type LibraryStatus, parse } from "./validation.ts";

/**
 * Recommending a game to people who follow you. They hear about it and find it on the game's page
 * and among their suggestions, and once they've played it, you hear that. The reason is picked and
 * never written, and only those who chose to hear from a player can get one: there's nothing to
 * moderate. Unfollowing stops them, and a block (which takes the follow with it) removes them too.
 */

export const RECOMMENDATION_REASONS = recommendations.reason.enumValues;
export type RecommendationReason = (typeof RECOMMENDATION_REASONS)[number];

/** How many people a game goes to at once. */
export const MAX_LISTENERS = 10;

/** How many games a player can recommend to the same person in a day. */
export const MOST_A_DAY = 5;

const DAY_MS = 86_400_000;

/** How many games a player recommended to the listed person in the last day. */
const givenToday = (fromId: string, now: Date) => sql<number>`(
  select count(*)::int from ${recommendations} r
   where r.from_id = ${fromId} and r.to_id = ${personId}
     and r.created_at > ${new Date(now.getTime() - DAY_MS).toISOString()}::timestamptz)`;

/** Someone a game can be recommended to. */
export interface Listener extends PersonBrief {
  /** Where they are with the game, if they have it. */
  status: LibraryStatus | null;
  /** They've played it, or are playing it. */
  played: boolean;
  /** This player recommended it to them before. */
  told: boolean;
  /** This player has recommended them enough for today. */
  full: boolean;
}

/** The people who follow a player, for a game to recommend: first those who don't know it yet. */
export async function listListeners(
  db: DbOrTx,
  userId: string,
  gameId: string,
  { limit = 100, now = new Date() }: { limit?: number; now?: Date } = {},
): Promise<Listener[]> {
  if (!z.uuid().safeParse(gameId).success) return [];
  const played = sql<boolean>`(
    coalesce(${libraryEntries.status} in ('finished', 'playing', 'paused', 'dropped'), false)
    or exists (select 1 from ${saves} s where s.user_id = ${personId} and s.game_id = ${gameId}))`;
  const told = sql<boolean>`exists (
    select 1 from ${recommendations} r
     where r.to_id = ${personId} and r.game_id = ${gameId} and r.from_id = ${userId})`;
  return db
    .select({
      id: users.id,
      handle: users.handle,
      name: users.name,
      image: users.image,
      status: libraryEntries.status,
      played,
      told,
      full: sql<boolean>`${givenToday(userId, now)} >= ${MOST_A_DAY}`,
    })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followerId))
    .leftJoin(
      libraryEntries,
      and(eq(libraryEntries.userId, users.id), eq(libraryEntries.gameId, gameId)),
    )
    .where(eq(follows.followedId, userId))
    .orderBy(told, played, sql`lower(${users.name})`, users.id)
    .limit(limit);
}

const recommendationSchema = z.object({
  gameId: z.uuid(),
  to: z
    .array(z.string())
    .min(1, "Choose who to recommend it to")
    .max(MAX_LISTENERS, `Up to ${MAX_LISTENERS} people at once`),
  reason: z.enum(RECOMMENDATION_REASONS),
});
export type RecommendationInput = z.input<typeof recommendationSchema>;

/**
 * Recommends a game to some of a player's followers, once each. Returns who got it: not those who
 * had it from this player before, stopped following them or got enough today.
 */
export async function recommendGame(
  db: DbOrTx,
  userId: string,
  input: RecommendationInput,
  { now = new Date() }: { now?: Date } = {},
): Promise<string[]> {
  const { gameId, to, reason } = parse(recommendationSchema, input);
  await assertWithinLimit(db, userId, "recommend", now);
  await assertCanPostPublicly(db, userId);
  return db.transaction(async (tx) => {
    const [game] = await tx
      .select({ id: games.id })
      .from(games)
      .where(and(eq(games.id, gameId), listed));
    if (!game) throw notFound("Game");
    // Serialised with blockUser, which removes the follow: a block can't land in between.
    await tx
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, to))
      .orderBy(users.id)
      .for("share");
    const listeners = await tx
      .select({ id: users.id })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followerId))
      .where(
        and(
          eq(follows.followedId, userId),
          inArray(follows.followerId, to),
          lt(givenToday(userId, now), MOST_A_DAY),
        ),
      );
    if (listeners.length === 0) return [];
    const given = await tx
      .insert(recommendations)
      .values(
        listeners.map(({ id }) => ({ fromId: userId, toId: id, gameId, reason, createdAt: now })),
      )
      .onConflictDoNothing()
      .returning({ id: recommendations.id, toId: recommendations.toId });
    await notifyMany(
      tx,
      given.map(({ id, toId }) => ({
        userId: toId,
        actorId: userId,
        kind: "recommendation",
        recommendationId: id,
      })),
    );
    return given.map(({ toId }) => toId);
  });
}

/** Someone who recommended a game, and why. */
export interface Recommender extends PersonBrief {
  reason: RecommendationReason;
}

const recommender = {
  id: users.id,
  handle: users.handle,
  name: users.name,
  image: users.image,
  reason: recommendations.reason,
};

/** Who recommended a game to a player, the latest first, for the game's page. */
export function listRecommenders(
  db: DbOrTx,
  userId: string,
  gameId: string,
  limit = 5,
): Promise<Recommender[]> {
  return db
    .select(recommender)
    .from(recommendations)
    .innerJoin(users, eq(users.id, recommendations.fromId))
    .where(and(eq(recommendations.toId, userId), eq(recommendations.gameId, gameId)))
    .orderBy(desc(recommendations.createdAt))
    .limit(limit);
}

export interface RecommendedGame {
  game: GameSummary;
  /** The latest first. */
  by: Recommender[];
}

/** Games people recommended to a player who hasn't done anything with them yet, the latest first. */
export async function listRecommended(
  db: DbOrTx,
  userId: string,
  { limit = 12, safety }: { limit?: number } & SafetyOptions = {},
): Promise<RecommendedGame[]> {
  const rows = await db
    .select({ gameId: recommendations.gameId, by: recommender })
    .from(recommendations)
    .innerJoin(users, eq(users.id, recommendations.fromId))
    .innerJoin(games, eq(games.id, recommendations.gameId))
    .where(and(eq(recommendations.toId, userId), listed, isNewTo(userId, { safety })))
    .orderBy(desc(recommendations.createdAt))
    .limit(200);
  const byGame = new Map<string, Recommender[]>();
  for (const { gameId, by } of rows) byGame.set(gameId, [...(byGame.get(gameId) ?? []), by]);
  const ids = [...byGame.keys()].slice(0, limit);
  const cards = new Map((await getGamesByIds(db, ids)).map((game) => [game.id, game]));
  return ids.flatMap((id) => {
    const game = cards.get(id);
    return game ? [{ game, by: byGame.get(id) ?? [] }] : [];
  });
}

/**
 * Finds the recommendations that were followed since they were made, and tells whoever made them,
 * once. In one place and once an hour rather than wherever a game can become played: by hand, from
 * a connected account or in an import. An import says what was played before, so it doesn't count
 * by itself; a day played since does.
 */
export async function tellRecommenders(db: DbOrTx, now = new Date()) {
  const at = sql`${now.toISOString()}::timestamptz`;
  const theirs = sql`s.user_id = r.to_id and s.game_id = r.game_id`;
  const told = await db.execute<{ id: string }>(sql`
    with followed as (
      update ${recommendations} r set played_at = ${at}
       where r.played_at is null and r.created_at > ${at} - interval '1 year' and (
         exists (select 1 from ${saves} s where ${theirs}
                    and s.imported_at is null and s.created_at > r.created_at)
         or exists (select 1 from ${saves} s join ${playSessions} p on p.save_id = s.id
                     where ${theirs} and p.played_on >= r.created_at::date)
         or (exists (select 1 from ${libraryEntries} l
                      where l.user_id = r.to_id and l.game_id = r.game_id
                        and l.status in ('playing', 'finished') and l.updated_at > r.created_at)
             and not exists (select 1 from ${saves} s where ${theirs} and s.imported_at is not null)))
       returning r.id, r.from_id, r.to_id, r.game_id, r.created_at
    )
    insert into ${notifications} (user_id, actor_id, kind, recommendation_id)
    select r.from_id, r.to_id, 'recommendation_played', r.id from followed r
     where not exists (select 1 from ${saves} s where ${theirs} and s.created_at <= r.created_at)
        on conflict do nothing
    returning id`);
  return told.length;
}

/** Which of these people follow a player, and so can get recommendations from them. */
export async function whoFollows(db: DbOrTx, userId: string, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db
    .select({ id: follows.followerId })
    .from(follows)
    .where(and(eq(follows.followedId, userId), inArray(follows.followerId, ids)));
  return new Set(rows.map(({ id }) => id));
}
