import type { DbOrTx } from "@memcard/db";
import { follows, games, playSessions, playTimers, users } from "@memcard/db/schema";
import { and, desc, eq, exists, gt, isNotNull, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { CoreError, notFound } from "./errors.ts";
import { type GameSummary, summaryColumns } from "./games.ts";
import { getStatus } from "./library.ts";
import { assertWithinLimit } from "./limits.ts";
import { logPlaySession } from "./play-log.ts";
import { isoDay, trackedGame } from "./playtime.ts";
import { notBlocked } from "./safety.ts";
import { writeStatus } from "./status.ts";
import { parse, sessionInputSchema } from "./validation.ts";

/**
 * "I'm playing now": a clock that a player starts on a game and stops when they do, which leaves a
 * session with its hours in their diary. It's for consoles, which tell us nothing: what a connected
 * account sees them play is written down by itself (playtime.ts). One at a time.
 */

/** They probably forgot to stop it: nobody sees them playing, and how long it was is theirs to say. */
const FORGOTTEN_HOURS = 8;
/** Nobody remembers how long it was. */
const GONE_HOURS = 72;

const hoursBefore = (now: Date, hours: number) => new Date(now.getTime() - hours * 3_600_000);

/** What a player is playing and since when, or null. */
export async function getPlayTimer(db: DbOrTx, userId: string, now = new Date()) {
  const [timer] = await db
    .select({ game: summaryColumns, startedAt: playTimers.startedAt, shared: playTimers.shared })
    .from(playTimers)
    .innerJoin(games, eq(games.id, playTimers.gameId))
    .where(
      and(eq(playTimers.userId, userId), gt(playTimers.startedAt, hoursBefore(now, GONE_HOURS))),
    );
  if (!timer) return null;
  return { ...timer, forgotten: timer.startedAt <= hoursBefore(now, FORGOTTEN_HOURS) };
}

export type PlayTimer = NonNullable<Awaited<ReturnType<typeof getPlayTimer>>>;

/** Starts the clock on a game, which is what they're playing now. Pressed twice, it goes on. */
export async function startPlayTimer(db: DbOrTx, userId: string, gameId: string, now = new Date()) {
  if (!z.uuid().safeParse(gameId).success) throw notFound("Game");
  await assertWithinLimit(db, userId, "save");
  await db.transaction(async (tx) => {
    const [game] = await tx
      .select({ title: games.title, tracked: trackedGame(userId) })
      .from(games)
      .where(eq(games.id, gameId));
    if (!game) throw notFound("Game");
    if (game.tracked)
      throw new CoreError(
        "conflict",
        `Your connected account already tells us when you play ${game.title}`,
      );
    const [started] = await tx
      .insert(playTimers)
      .values({ userId, gameId, startedAt: now })
      .onConflictDoUpdate({
        target: playTimers.userId,
        set: { gameId, startedAt: now },
        setWhere: or(
          isNull(playTimers.gameId),
          lte(playTimers.startedAt, hoursBefore(now, GONE_HOURS)),
        ),
      })
      .returning({ userId: playTimers.userId });
    if (!started) {
      const running = await getPlayTimer(tx, userId, now);
      if (running?.game.id === gameId) return;
      throw new CoreError("conflict", `You're still playing ${running?.game.title}: stop it first`);
    }
    // A finished game stays finished until there's a session to say otherwise.
    const status = await getStatus(tx, userId, gameId);
    if (status !== "playing" && status !== "finished")
      await writeStatus(tx, userId, gameId, "playing");
  });
}

const stopSchema = sessionInputSchema.pick({ note: true }).extend({
  minutes: z
    .number("Say how long you played")
    .int()
    .min(1, "Say how long you played")
    .max(1440, "A day at most"),
  /** Where the player is ("Europe/Madrid"), to know which day of theirs it was. */
  timeZone: z.string().max(60).nullish(),
});

/**
 * Stops the clock and writes down the session, as long as the player says it was: they may have
 * started before they pressed the button, or stopped long before.
 */
export async function savePlayTimer(
  db: DbOrTx,
  userId: string,
  input: z.input<typeof stopSchema>,
  now = new Date(),
) {
  const { minutes, note, timeZone } = parse(stopSchema, input);
  return db.transaction(async (tx) => {
    // Locked: two taps would write it down twice.
    const [timer] = await tx
      .select({ gameId: playTimers.gameId, startedAt: playTimers.startedAt })
      .from(playTimers)
      .where(and(eq(playTimers.userId, userId), isNotNull(playTimers.gameId)))
      .for("update");
    if (!timer?.gameId) throw notFound("Timer");
    const length = minutes * 60_000;
    const startedAt = new Date(Math.min(timer.startedAt.getTime(), now.getTime() - length));
    const logged = await logPlaySession(tx, userId, {
      gameId: timer.gameId,
      playedOn: isoDay(startedAt, timeZone),
      minutes,
      note,
    });
    await tx
      .update(playSessions)
      .set({ startedAt, endedAt: new Date(startedAt.getTime() + length) })
      .where(eq(playSessions.id, logged.sessionId));
    await dropPlayTimer(tx, userId);
    return logged;
  });
}

/** Stops the clock and forgets it ran. */
export async function dropPlayTimer(db: DbOrTx, userId: string) {
  await db.update(playTimers).set({ gameId: null }).where(eq(playTimers.userId, userId));
}

/** Whether the people they follow see what they're playing, from now on. */
export async function sharePlayTimer(db: DbOrTx, userId: string, shared: boolean) {
  await db.update(playTimers).set({ shared }).where(eq(playTimers.userId, userId));
}

/**
 * Who is playing right now, as far as a viewer may know: only the people a player follows see it,
 * while the clock runs and the player wants it seen.
 */
const seenPlaying = (db: DbOrTx, viewerId: string, who?: SQL) =>
  db
    .select({
      game: summaryColumns,
      id: users.id,
      handle: users.handle,
      name: users.name,
      image: users.image,
    })
    .from(playTimers)
    .innerJoin(
      follows,
      and(eq(follows.followerId, playTimers.userId), eq(follows.followedId, viewerId)),
    )
    .innerJoin(users, eq(users.id, playTimers.userId))
    .innerJoin(games, eq(games.id, playTimers.gameId))
    .where(
      and(
        who,
        playTimers.shared,
        gt(playTimers.startedAt, hoursBefore(new Date(), FORGOTTEN_HOURS)),
        notBlocked(viewerId, users.id),
      ),
    )
    .orderBy(desc(playTimers.startedAt), users.handle);

/** The people a player follows who are playing right now, and what: the latest to start first. */
export function friendsPlayingNow(db: DbOrTx, viewerId: string) {
  const mine = alias(follows, "mine");
  return seenPlaying(
    db,
    viewerId,
    exists(
      db
        .select({ one: sql`1` })
        .from(mine)
        .where(and(eq(mine.followerId, viewerId), eq(mine.followedId, playTimers.userId))),
    ),
  );
}

/** The game a player is playing right now, if the viewer may know. */
export async function getPlayingNow(
  db: DbOrTx,
  playerId: string,
  viewerId: string,
): Promise<GameSummary | null> {
  const [now] = await seenPlaying(db, viewerId, eq(playTimers.userId, playerId));
  return now?.game ?? null;
}
