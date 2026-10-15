import type { DbOrTx } from "@memcard/db";
import {
  follows,
  games,
  gameTags,
  libraryEntries,
  playSessions,
  reviewLikes,
  reviews,
  saves,
  tags,
  users,
} from "@memcard/db/schema";
import { eq, sql } from "drizzle-orm";

/**
 * Badges for milestones, worked out from what a player has logged: nothing
 * is stored, so a badge appears (or goes, if its saves are deleted) as soon
 * as the numbers change, and imports count like everything else.
 */
export interface BadgeCounts {
  saves: number;
  reviews: number;
  /** Games marked finished. */
  finished: number;
  /** Primary genres among finished games. */
  genres: number;
  /** Saves started (or finished) within a week of the game's release. */
  dayOne: number;
  /** Saves played 20 years or more after the game came out. */
  retro: number;
  hours: number;
  likesReceived: number;
  followers: number;
  replays: number;
  /** Game of the Year winners finished. */
  goty: number;
}

export const BADGES = [
  { id: "first-save", metric: "saves", target: 1 },
  { id: "first-review", metric: "reviews", target: 1 },
  { id: "critic", metric: "reviews", target: 25 },
  { id: "finished-10", metric: "finished", target: 10 },
  { id: "finished-50", metric: "finished", target: 50 },
  { id: "finished-100", metric: "finished", target: 100 },
  { id: "genre-explorer", metric: "genres", target: 5 },
  { id: "goty-hunter", metric: "goty", target: 5 },
  { id: "day-one", metric: "dayOne", target: 1 },
  { id: "time-traveller", metric: "retro", target: 1 },
  { id: "replayer", metric: "replays", target: 1 },
  { id: "marathon", metric: "hours", target: 100 },
  { id: "loved", metric: "likesReceived", target: 10 },
  { id: "followed", metric: "followers", target: 10 },
] as const satisfies readonly { id: string; metric: keyof BadgeCounts; target: number }[];

export type BadgeId = (typeof BADGES)[number]["id"];

export interface Badge {
  id: BadgeId;
  earned: boolean;
  /** Progress towards the target, capped at it. */
  value: number;
  target: number;
}

/** Which badges the numbers earn, in a fixed order, with progress for the rest. */
export function evaluateBadges(counts: BadgeCounts): Badge[] {
  return BADGES.map(({ id, metric, target }) => {
    const value = Math.min(target, Math.floor(counts[metric]));
    return { id, earned: value >= target, value, target };
  });
}

/** Everything the badges need, in one query. */
export async function getBadgeCounts(db: DbOrTx, userId: string): Promise<BadgeCounts> {
  const finishedGames = sql`(select ${libraryEntries.gameId} from ${libraryEntries}
    where ${libraryEntries.userId} = ${userId} and ${libraryEntries.status} = 'finished')`;
  const played = sql`coalesce(s.started_on, s.finished_on)`;
  const [row] = await db
    .select({
      saves: sql<number>`(select count(*)::int from ${saves} where ${saves.userId} = ${userId})`,
      reviews: sql<number>`(select count(*)::int from ${reviews}
        join ${saves} on ${saves.id} = ${reviews.saveId} where ${saves.userId} = ${userId})`,
      finished: sql<number>`(select count(*)::int from ${finishedGames} f)`,
      genres: sql<number>`(select count(distinct ${games.primaryGenreId})::int from ${games}
        where ${games.id} in ${finishedGames})`,
      goty: sql<number>`(select count(distinct ${gameTags.gameId})::int from ${gameTags}
        join ${tags} on ${tags.id} = ${gameTags.tagId}
        where ${tags.slug} = 'goty' and ${gameTags.gameId} in ${finishedGames})`,
      dayOne: sql<number>`(select count(*)::int from ${saves} s join ${games} g on g.id = s.game_id
        where s.user_id = ${userId} and g.first_released_on is not null
          and ${played} >= g.first_released_on and ${played} <= g.first_released_on + 7)`,
      retro: sql<number>`(select count(*)::int from ${saves} s join ${games} g on g.id = s.game_id
        where s.user_id = ${userId} and g.first_released_on is not null
          and ${played} >= g.first_released_on + interval '20 years')`,
      hours: sql<number>`(select coalesce(sum(ps.minutes), 0)::int / 60 from ${playSessions} ps
        join ${saves} s on s.id = ps.save_id where s.user_id = ${userId})`,
      likesReceived: sql<number>`(select count(*)::int from ${reviewLikes} rl
        join ${saves} s on s.id = rl.save_id where s.user_id = ${userId})`,
      followers: sql<number>`(select count(*)::int from ${follows} where ${follows.followedId} = ${userId})`,
      replays: sql<number>`(select count(*)::int from ${saves}
        where ${saves.userId} = ${userId} and ${saves.isReplay})`,
    })
    .from(users)
    .where(eq(users.id, userId));
  return (
    row ?? {
      saves: 0,
      reviews: 0,
      finished: 0,
      genres: 0,
      goty: 0,
      dayOne: 0,
      retro: 0,
      hours: 0,
      likesReceived: 0,
      followers: 0,
      replays: 0,
    }
  );
}

export async function getBadges(db: DbOrTx, userId: string) {
  return evaluateBadges(await getBadgeCounts(db, userId));
}
