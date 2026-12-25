import type { DbOrTx } from "@memcard/db";
import { games, libraryEntries, playSessions, saves } from "@memcard/db/schema";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { notFound } from "./errors.ts";
import { outerGameId, summaryColumns } from "./games.ts";
import { assertWithinLimit } from "./limits.ts";
import { trackedGame } from "./playtime.ts";
import { assertCanPostPublicly } from "./standing.ts";
import { recomputeGameStats } from "./stats.ts";
import { writeStatus } from "./status.ts";
import { type PlaySessionInput, parse, playSessionInputSchema } from "./validation.ts";

/**
 * Logging a play session without hunting for the right save: the games a player
 * is in the middle of, and one call that files the session under the right save,
 * starting one when there's none to continue.
 */

/** How long after a finished playthrough a session still counts as part of it. */
const FINISHED_GRACE_DAYS = 14;
/** How far back a game played still counts as "in progress". */
const RECENT_DAYS = 90;

/**
 * Games to log a session for: those marked Playing first, then anything with a
 * session or an unfinished save in the last 90 days; the most recently played first.
 */
export async function listGamesToLog(db: DbOrTx, userId: string, limit = 12) {
  const recentSince = sql`current_date - ${RECENT_DAYS}::int`;
  const candidates = sql`(
    select ${libraryEntries.gameId} from ${libraryEntries}
     where ${libraryEntries.userId} = ${userId} and ${libraryEntries.status} = 'playing'
    union
    select s.game_id from ${saves} s join ${playSessions} ps on ps.save_id = s.id
     where s.user_id = ${userId} and ps.played_on >= ${recentSince}
    union
    select s.game_id from ${saves} s
     where s.user_id = ${userId} and s.finished_on is null
       and coalesce(s.started_on, s.created_at::date) >= ${recentSince}
  )`;
  const mine = sql`from ${playSessions} ps join ${saves} s on s.id = ps.save_id
                   where s.user_id = ${userId} and s.game_id = ${outerGameId}`;
  const playing = sql<boolean>`exists (
    select 1 from ${libraryEntries} le
     where le.user_id = ${userId} and le.game_id = ${outerGameId} and le.status = 'playing')`;
  return db
    .select({
      ...summaryColumns,
      lastPlayedOn: sql<string | null>`(select max(ps.played_on)::text ${mine})`,
      minutes: sql<number>`(select coalesce(sum(ps.minutes), 0)::int ${mine})`,
      sessions: sql<number>`(select count(*)::int ${mine})`,
      playing,
      /** Its sessions come by themselves. */
      tracked: trackedGame(userId),
    })
    .from(games)
    .where(inArray(games.id, candidates))
    .orderBy(desc(playing), sql`(select max(ps.played_on) ${mine}) desc nulls last`, games.title)
    .limit(Math.min(Math.max(limit, 1), 50));
}

export type GameToLog = Awaited<ReturnType<typeof listGamesToLog>>[number];

/**
 * Logs a session for a game. It goes to the playthrough in progress (the newest
 * unfinished save); else to the one finished in the last two weeks or after the
 * session's date (a late entry for it); else a new save starts on that day, as a
 * replay if the game was finished before. The game is marked Playing unless that
 * playthrough is finished.
 */
export async function logPlaySession(db: DbOrTx, userId: string, input: PlaySessionInput) {
  const data = parse(playSessionInputSchema, input);
  await assertWithinLimit(db, userId, "save");
  // Session notes show on the public save page.
  if (data.note) await assertCanPostPublicly(db, userId);
  return db.transaction(async (tx) => {
    const [game] = await tx.select({ id: games.id }).from(games).where(eq(games.id, data.gameId));
    if (!game) throw notFound("Game");

    const mine = and(eq(saves.userId, userId), eq(saves.gameId, data.gameId));
    const [open] = await tx
      .select({ id: saves.id })
      .from(saves)
      .where(and(mine, isNull(saves.finishedOn)))
      .orderBy(desc(saves.createdAt))
      .limit(1);
    const [latest] = open
      ? []
      : await tx
          .select({ id: saves.id, finishedOn: saves.finishedOn })
          .from(saves)
          .where(mine)
          .orderBy(desc(saves.finishedOn), desc(saves.createdAt))
          .limit(1);
    const lateEntry =
      latest?.finishedOn != null &&
      (data.playedOn <= latest.finishedOn ||
        daysBetween(latest.finishedOn, data.playedOn) <= FINISHED_GRACE_DAYS);

    let saveId = open?.id ?? (lateEntry ? latest?.id : undefined);
    const started = !saveId;
    if (!saveId) {
      const [save] = await tx
        .insert(saves)
        .values({ userId, gameId: data.gameId, startedOn: data.playedOn, isReplay: !!latest })
        .returning({ id: saves.id });
      if (!save) throw new Error("Insert returned no row");
      saveId = save.id;
      await recomputeGameStats(tx, data.gameId);
    }
    const [session] = await tx
      .insert(playSessions)
      .values({
        saveId,
        playedOn: data.playedOn,
        minutes: data.minutes ?? null,
        note: data.note,
      })
      .returning({ id: playSessions.id });
    if (!lateEntry) await writeStatus(tx, userId, data.gameId, "playing");
    return { saveId, sessionId: session?.id as string, started };
  });
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/**
 * The player's rhythm, from their sessions: the streak of consecutive days with
 * one (alive while the latest is today or yesterday, as `today` sees it), and
 * this week's time and sessions (the last 7 days, today included).
 */
export async function playRhythm(db: DbOrTx, userId: string, today: string) {
  const rows = await db.execute<{ day: string; minutes: number; sessions: number }>(sql`
    select ps.played_on::text as day, coalesce(sum(ps.minutes), 0)::int as minutes,
           count(*)::int as sessions
      from ${playSessions} ps join ${saves} s on s.id = ps.save_id
     where s.user_id = ${userId} and ps.played_on <= ${today}::date
       and ps.played_on > ${today}::date - 400
     group by ps.played_on
     order by ps.played_on desc`);
  const days = new Set(rows.map((r) => r.day));
  const shift = (day: string, by: number) =>
    new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);
  let cursor = days.has(today) ? today : shift(today, -1);
  let streak = 0;
  while (days.has(cursor)) {
    streak++;
    cursor = shift(cursor, -1);
  }
  const weekStart = shift(today, -6);
  const week = rows.filter((r) => r.day >= weekStart);
  return {
    streak,
    weekMinutes: week.reduce((sum, r) => sum + r.minutes, 0),
    weekSessions: week.reduce((sum, r) => sum + r.sessions, 0),
  };
}
