import type { DbOrTx } from "@memcard/db";
import {
  dailyProgress,
  follows,
  gameSeries,
  games,
  gameTags,
  libraryEntries,
  notifications,
  playedWith,
  playSessions,
  recommendations,
  reviewLikes,
  reviews,
  saves,
  tags,
  users,
} from "@memcard/db/schema";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { listed } from "./browse.ts";
import { getDailyRecord, utcDay } from "./daily.ts";
import { family, gotyTagCondition, isOut } from "./games.ts";
import { countGoalsReached } from "./goals.ts";
import { shownReview } from "./safety.ts";

/**
 * Badges for milestones, worked out from what a player has done: which ones
 * they have isn't stored, so a badge appears (or goes, if its saves are
 * deleted) as soon as the numbers change, and imports count like everything
 * else. What's kept is that they were told about one (`tellBadges`).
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
  /** Series of three games or more with every one that's out finished, in one edition or another. */
  series: number;
  /** Their longest run of daily puzzles, in days. */
  dailyStreak: number;
  /** Daily puzzles solved with the first guess, on their day. */
  dailyAces: number;
  /** Games they say they played with someone who didn't take their name off. */
  together: number;
  /** Games played by whoever they recommended them to. */
  matches: number;
  /** Years in which they finished as many games as they wanted to. */
  goals: number;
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
  { id: "completionist", metric: "series", target: 1 },
  { id: "goal-reached", metric: "goals", target: 1 },
  { id: "day-one", metric: "dayOne", target: 1 },
  { id: "time-traveller", metric: "retro", target: 1 },
  { id: "replayer", metric: "replays", target: 1 },
  { id: "marathon", metric: "hours", target: 100 },
  { id: "thousand-hours", metric: "hours", target: 1000 },
  { id: "daily-week", metric: "dailyStreak", target: 7 },
  { id: "daily-month", metric: "dailyStreak", target: 30 },
  { id: "daily-ace", metric: "dailyAces", target: 1 },
  { id: "player-two", metric: "together", target: 5 },
  { id: "matchmaker", metric: "matches", target: 1 },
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
 * Everything the badges need, in four queries. The biggest walks the player's
 * saves once and looks each game up by primary key, so a long diary costs a
 * few thousand index probes rather than scans of the whole catalogue.
 */
export async function getBadgeCounts(db: DbOrTx, userId: string): Promise<BadgeCounts> {
  const simpleCounts = db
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
      dailyAces: sql<number>`(select count(*)::int from ${dailyProgress} d
        where d.user_id = ${userId} and d.points > 0 and cardinality(d.guesses) = 1
          and d.completed_at < (d.day + 1)::timestamp at time zone 'UTC')`,
      together: sql<number>`(select count(distinct s.game_id)::int from ${playedWith} p
        join ${saves} s on s.id = p.save_id
        where s.user_id = ${userId} and p.declined_at is null)`,
      matches: sql<number>`(select count(*)::int from ${recommendations} r
        where r.from_id = ${userId} and r.played_at is not null)`,
    })
    .from(users)
    .where(eq(users.id, userId));

  // Dates come from the save, or from its play sessions (Steam syncs log sessions, not dates).
  // "Finished" is any game with a finish date, or marked finished: a replay set back to
  // playing doesn't take the first finish away. Release dates that only say the year never
  // count for day one. Dates after tomorrow are typos.
  const fromTheDiary = db.execute<{
    finished: number;
    genres: number;
    goty: number;
    day_one: number;
    retro: number;
    series: number;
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
    ),
    families as (
      select distinct ${family} as id from finished f join ${games} on ${games.id} = f.game_id
    ),
    -- Of the series they've finished three games of, the ones with none left.
    begun as (
      select ${gameSeries.seriesId} as id from ${gameSeries} join families f on f.id = ${gameSeries.gameId}
       group by 1 having count(*) >= 3
    )
    select
      (select count(distinct game_id)::int from finished) as finished,
      (select count(distinct primary_genre_id)::int from finished) as genres,
      (select count(distinct f.game_id)::int from finished f where exists(
        select 1 from ${gameTags} gt join ${tags} t on t.id = gt.tag_id
        where gt.game_id = f.game_id and ${gotyTagCondition})) as goty,
      (select count(*)::int from mine where released is not null
        and to_char(released, 'MM-DD') not in ('01-01', '12-31')
        and started >= released and started < released + 7) as day_one,
      (select count(*)::int from mine where released is not null
        and last_played >= released + interval '20 years'
        and last_played <= current_date + 1) as retro,
      -- One missing is enough. Not "not exists", for which Postgres reads the whole catalogue.
      (select count(*)::int from begun where (
        select 1 from ${gameSeries} join ${games} on ${games.id} = ${gameSeries.gameId}
         where ${gameSeries.seriesId} = begun.id and ${listed} and ${isOut}
           and ${family} not in (select id from families) limit 1) is null) as series
  `);
  const [[simple], [more], daily, goals] = await Promise.all([
    simpleCounts,
    fromTheDiary,
    getDailyRecord(db, userId, utcDay(new Date())),
    countGoalsReached(db, userId),
  ]);
  if (!simple) return { ...NO_COUNTS };
  return {
    ...simple,
    dailyStreak: daily.best,
    goals,
    series: more?.series ?? 0,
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
  series: 0,
  dailyStreak: 0,
  dailyAces: 0,
  together: 0,
  matches: 0,
  goals: 0,
};

export async function getBadges(db: DbOrTx, userId: string) {
  return evaluateBadges(await getBadgeCounts(db, userId));
}

/** The badge an id stands for, or null for one that this version doesn't know. */
export const badgeId = (id: string | null) => BADGES.find((badge) => badge.id === id)?.id ?? null;

/**
 * Tells a player about the badges they've earned and haven't heard of, once each: losing one and
 * earning it again isn't news. Whatever may earn one calls this. Returns the new ones.
 */
export async function tellBadges(db: DbOrTx, userId: string): Promise<BadgeId[]> {
  const [badges, told] = await Promise.all([
    getBadges(db, userId),
    db
      .select({ badge: notifications.badge })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, userId),
          eq(notifications.kind, "badge"),
          isNull(notifications.actorId),
          isNotNull(notifications.badge),
        ),
      ),
  ]);
  const known = new Set(told.map(({ badge }) => badge));
  const news = badges.filter(({ id, earned }) => earned && !known.has(id));
  if (news.length === 0) return [];
  const rows = await db
    .insert(notifications)
    .values(news.map(({ id }) => ({ userId, kind: "badge" as const, badge: id })))
    .onConflictDoNothing()
    .returning({ badge: notifications.badge });
  return rows.flatMap(({ badge }) => badgeId(badge) ?? []);
}

/** Longer than between two runs of the job, which may start late. */
const LATELY = "3 hours";

/**
 * The same for badges earned without doing anything here: likes, followers and whoever played what
 * they recommended, all of which left them a notification lately, and the accounts that have just
 * brought something (`synced`). Every hour. Returns how many players heard of one.
 */
export async function tellBadgesEarnedMeanwhile(
  db: DbOrTx,
  synced: string[],
  { deadline = Number.POSITIVE_INFINITY }: { deadline?: number } = {},
) {
  const others = await db
    .selectDistinct({ userId: notifications.userId })
    .from(notifications)
    .where(
      and(
        inArray(notifications.kind, ["review_like", "follow", "recommendation_played"]),
        sql`${notifications.createdAt} > now() - ${LATELY}::interval`,
      ),
    );
  let players = 0;
  for (const userId of new Set([...synced, ...others.map((row) => row.userId)])) {
    if (Date.now() > deadline) break;
    if ((await tellBadges(db, userId)).length > 0) players += 1;
  }
  return players;
}
