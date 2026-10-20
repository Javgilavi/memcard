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
import { gotyTagCondition } from "./games.ts";
import { shownReview } from "./safety.ts";

/**
 * Badges for milestones, worked out from what a player has logged: nothing
 * is stored, so a badge appears (or goes, if its saves are deleted) as soon
 * as the numbers change, and imports count like everything else.
 */
export interface BadgeCounts {
  saves: number;
  reviews: number;
  /** Games finished (with a finish date, or marked finished). */
  finished: number;
  /** Primary genres among finished games. */
  genres: number;
  /** Saves started in the game's first week out. */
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

/**
 * Everything the badges need, in two queries. The second walks the player's
 * saves once and looks each game up by primary key, so a long diary costs a
 * few thousand index probes rather than scans of the whole catalogue.
 */
export async function getBadgeCounts(db: DbOrTx, userId: string): Promise<BadgeCounts> {
  const [simple] = await db
    .select({
      saves: sql<number>`(select count(*)::int from ${saves} where ${saves.userId} = ${userId})`,
      reviews: sql<number>`(select count(*)::int from ${reviews}
        join ${saves} on ${saves.id} = ${reviews.saveId}
        where ${saves.userId} = ${userId} and ${shownReview('"reviews"')})`,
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
  if (!simple) return { ...NO_COUNTS };

  // Dates come from the save, or from its play sessions (Steam syncs log sessions, not dates).
  // "Finished" is any game with a finish date, or marked finished: a replay set back to
  // playing doesn't take the first finish away. Release dates on 1 January are usually
  // only a year (Wikidata), so they never count for day one. Dates after tomorrow are typos.
  const rows = await db.execute<{
    finished: number;
    genres: number;
    goty: number;
    day_one: number;
    retro: number;
  }>(sql`
    with mine as (
      select s.game_id, g.first_released_on as released, g.primary_genre_id,
        s.finished_on is not null as finished,
        coalesce(s.started_on,
          (select min(ps.played_on) from ${playSessions} ps where ps.save_id = s.id)) as started,
        greatest(s.started_on, s.finished_on,
          (select max(ps.played_on) from ${playSessions} ps where ps.save_id = s.id)) as last_played
      from ${saves} s join ${games} g on g.id = s.game_id
      where s.user_id = ${userId}
    ),
    finished as (
      select game_id, primary_genre_id from mine where finished
      union
      select g.id, g.primary_genre_id from ${libraryEntries} l join ${games} g on g.id = l.game_id
      where l.user_id = ${userId} and l.status = 'finished'
    )
    select
      (select count(distinct game_id)::int from finished) as finished,
      (select count(distinct primary_genre_id)::int from finished) as genres,
      (select count(distinct f.game_id)::int from finished f where exists(
        select 1 from ${gameTags} gt join ${tags} t on t.id = gt.tag_id
        where gt.game_id = f.game_id and ${gotyTagCondition})) as goty,
      (select count(*)::int from mine where released is not null
        and to_char(released, 'MM-DD') <> '01-01'
        and started >= released and started < released + 7) as day_one,
      (select count(*)::int from mine where released is not null
        and last_played >= released + interval '20 years'
        and last_played <= current_date + 1) as retro
  `);
  const more = rows[0];
  return {
    ...simple,
    finished: more?.finished ?? 0,
    genres: more?.genres ?? 0,
    goty: more?.goty ?? 0,
    dayOne: more?.day_one ?? 0,
    retro: more?.retro ?? 0,
  };
}

const NO_COUNTS: BadgeCounts = {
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
};

export async function getBadges(db: DbOrTx, userId: string) {
  return evaluateBadges(await getBadgeCounts(db, userId));
}
