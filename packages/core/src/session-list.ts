import type { DbOrTx } from "@memcard/db";
import { games, playSessions, saves } from "@memcard/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { summaryColumns } from "./games.ts";

/**
 * Reading play sessions across a player's saves: the list in the diary and
 * on the profile, and the days they played.
 */

/**
 * A session's columns. When it started and ended is only for its own player
 * (`own`): it would tell strangers what hours someone keeps.
 */
export function sessionColumns(own: boolean) {
  return {
    id: playSessions.id,
    playedOn: playSessions.playedOn,
    minutes: playSessions.minutes,
    note: playSessions.note,
    source: playSessions.source,
    startedAt: own ? playSessions.startedAt : sql<Date | null>`null`,
    endedAt: own ? playSessions.endedAt : sql<Date | null>`null`,
  };
}

/**
 * A player's sessions, newest first, each with its game. `before` is the last
 * session of the page before (its id).
 */
export async function listPlaySessions(
  db: DbOrTx,
  userId: string,
  options: { viewerId?: string; before?: string; limit?: number } = {},
) {
  const order = sql`(${playSessions.playedOn}, coalesce(${playSessions.startedAt}, ${playSessions.createdAt}), ${playSessions.id})`;
  return db
    .select({
      ...sessionColumns(options.viewerId === userId),
      saveId: playSessions.saveId,
      game: summaryColumns,
    })
    .from(playSessions)
    .innerJoin(saves, eq(saves.id, playSessions.saveId))
    .innerJoin(games, eq(games.id, saves.gameId))
    .where(
      and(
        eq(saves.userId, userId),
        options.before
          ? sql`${order} < (
              select c.played_on, coalesce(c.started_at, c.created_at), c.id
                from ${playSessions} c where c.id = ${options.before})`
          : undefined,
      ),
    )
    .orderBy(desc(order))
    .limit(Math.min(Math.max(options.limit ?? 50, 1), 200));
}

export type PlaySessionEntry = Awaited<ReturnType<typeof listPlaySessions>>[number];

/** Minutes and sessions per day from `from` to `to` (both included), only days with any. */
export async function getPlayActivity(db: DbOrTx, userId: string, from: string, to: string) {
  return db.execute<{ day: string; minutes: number; sessions: number }>(sql`
    select ps.played_on::text as day, coalesce(sum(ps.minutes), 0)::int as minutes,
           count(*)::int as sessions
      from ${playSessions} ps join ${saves} s on s.id = ps.save_id
     where s.user_id = ${userId} and ps.played_on between ${from}::date and ${to}::date
     group by ps.played_on
     order by ps.played_on`);
}
