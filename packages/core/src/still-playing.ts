import type { DbOrTx } from "@memcard/db";
import { games, libraryEntries, playSessions, saves } from "@memcard/db/schema";
import { and, desc, eq, lte, sql } from "drizzle-orm";
import { summaryColumns } from "./games.ts";
import { setFinishDate } from "./goals.ts";
import { getStatus, setStatus } from "./library.ts";
import type { LibraryStatus } from "./validation.ts";

/**
 * Games stay "Playing" long after they were last played: nobody goes back to say that they stopped,
 * and a connected Steam puts every game tried for an evening there. So they're asked, one at a time.
 */

/** A game stands still after this many days without play, or without a word about it. */
export const STANDS_STILL_AFTER = 21;

/** The outer entry's, table-qualified: in a query of one table they'd come out as bare `user_id`. */
const entryUser = sql.raw('"library_entries"."user_id"');
const entryGame = sql.raw('"library_entries"."game_id"');

/** The last day of play of the playthrough in progress: a session, or the day it was started. */
const lastPlayedOn = sql<string | null>`(
  select greatest(max(ps.played_on), max(s.started_on))::text
    from ${saves} s left join ${playSessions} ps on ps.save_id = s.id
   where s.user_id = ${entryUser} and s.game_id = ${entryGame} and s.finished_on is null)`;

/** The game being played that stands still, the latest of them first: that one's easiest to answer. */
export async function gameStandingStill(db: DbOrTx, userId: string, today: string) {
  // Saying "still playing" writes the status again, which counts as a word about it.
  const since = sql`greatest(${lastPlayedOn}::date, (${libraryEntries.updatedAt} at time zone 'UTC')::date)`;
  const [game] = await db
    .select({ ...summaryColumns, lastPlayedOn })
    .from(libraryEntries)
    .innerJoin(games, eq(games.id, libraryEntries.gameId))
    .where(
      and(
        eq(libraryEntries.userId, userId),
        eq(libraryEntries.status, "playing"),
        lte(since, sql`${today}::date - ${STANDS_STILL_AFTER}::int`),
      ),
    )
    .orderBy(desc(since), games.title)
    .limit(1);
  return game ?? null;
}

export type StandingStill = NonNullable<Awaited<ReturnType<typeof gameStandingStill>>>;

/** What a player can answer: still playing it, or what became of it. */
export type StillPlayingAnswer = Extract<
  LibraryStatus,
  "playing" | "finished" | "paused" | "dropped"
>;

/**
 * Writes the answer down. A game that was finished gets the last day it was played as its date, if
 * that's known. Returns that day, the save it's on with its rating, and what their Discord should hear.
 * A game they no longer have as being played (answered in another tab) stays as it is.
 */
export async function answerStillPlaying(
  db: DbOrTx,
  userId: string,
  gameId: string,
  answer: StillPlayingAnswer,
) {
  const nothing = { finishedOn: null, save: null, news: null };
  if ((await getStatus(db, userId, gameId)) !== "playing") return nothing;
  if (answer === "finished") {
    const [entry] = await db
      .select({ lastPlayedOn })
      .from(libraryEntries)
      .where(and(eq(libraryEntries.userId, userId), eq(libraryEntries.gameId, gameId)));
    if (entry?.lastPlayedOn) {
      const { news } = await setFinishDate(db, userId, gameId, entry.lastPlayedOn);
      const [save] = await db
        .select({ id: saves.id, rating: saves.rating })
        .from(saves)
        .where(and(eq(saves.userId, userId), eq(saves.gameId, gameId)))
        .orderBy(desc(saves.createdAt), desc(saves.id))
        .limit(1);
      return { finishedOn: entry.lastPlayedOn, save: save ?? null, news };
    }
  }
  await setStatus(db, userId, gameId, answer);
  return nothing;
}
