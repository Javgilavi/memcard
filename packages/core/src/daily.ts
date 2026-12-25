import type { Db, DbOrTx } from "@memcard/db";
import { dailyChallenges, dailyProgress, follows, games, users } from "@memcard/db/schema";
import { and, asc, desc, eq, gt, gte, inArray, lt, sql } from "drizzle-orm";
import { draftForDay } from "./daily-content.ts";
import { CoreError } from "./errors.ts";
import { notBlocked, type SafetyOptions } from "./safety.ts";

export const MAX_DAILY_GUESSES = 6;
export type DailyKind = "wordle" | "clues" | "cover" | "audio";
type Mark = "correct" | "present" | "absent";

export function utcDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function isValidDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && utcDay(date) === day;
}

export function normalizeAnswer(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function wordleMarks(answer: string, guess: string): Mark[] {
  const target = answer.toUpperCase().split("");
  const letters = guess.toUpperCase().split("");
  const result: Mark[] = Array(5).fill("absent");
  const remaining = new Map<string, number>();
  for (let i = 0; i < 5; i++) {
    if (letters[i] === target[i]) result[i] = "correct";
    else {
      const letter = target[i] ?? "";
      remaining.set(letter, (remaining.get(letter) ?? 0) + 1);
    }
  }
  for (let i = 0; i < 5; i++) {
    if (result[i] === "correct") continue;
    const letter = letters[i] ?? "";
    const n = remaining.get(letter) ?? 0;
    if (n > 0) {
      result[i] = "present";
      remaining.set(letter, n - 1);
    }
  }
  return result;
}

export function pointsForAttempt(attempt: number) {
  return attempt >= 1 && attempt <= MAX_DAILY_GUESSES ? 70 - attempt * 10 : 0;
}

/** What a day's puzzle asks for, to announce it without opening it or giving anything away. */
export function dailyAsks(day: string) {
  const { kind, subject } = draftForDay(day);
  return kind === "cover" ? "cover" : subject;
}

/** Idempotently freezes today's content in the database. No scheduler needed on Vercel. */
export async function ensureDailyChallenge(db: DbOrTx, day: string) {
  if (!isValidDay(day)) throw new CoreError("invalid", "Invalid day");
  const [existing] = await db.select().from(dailyChallenges).where(eq(dailyChallenges.day, day));
  if (existing) return existing;

  const draft = draftForDay(day);
  let game: typeof games.$inferSelect | undefined;
  if ("gameSlug" in draft) {
    [game] = await db.select().from(games).where(eq(games.slug, draft.gameSlug)).limit(1);
    if (!game) throw new Error(`Daily puzzle game missing from catalogue: ${draft.gameSlug}`);
    if (draft.kind === "cover" && !game.coverUrl) {
      throw new Error(`Daily puzzle cover missing: ${draft.gameSlug}`);
    }
  }
  const answer = draft.kind === "cover" ? game?.title : draft.answer;
  const coverUrl = draft.kind === "cover" ? game?.coverUrl : null;
  if (!answer || (draft.kind === "cover" && !coverUrl)) {
    throw new Error("Daily challenge content missing");
  }
  const [row] = await db
    .insert(dailyChallenges)
    .values({
      day,
      kind: draft.kind,
      subject: draft.subject,
      answer,
      aliases: draft.aliases,
      clues: draft.clues,
      gameId: game?.id,
      coverUrl,
    })
    .onConflictDoNothing()
    .returning();
  if (row) return row;
  const [concurrent] = await db.select().from(dailyChallenges).where(eq(dailyChallenges.day, day));
  if (!concurrent) throw new Error("Daily challenge could not be created");
  return concurrent;
}

function completed(progress: typeof dailyProgress.$inferSelect | undefined) {
  return !!progress?.completedAt;
}

/** Whether the user has finished the day's puzzle (solved it or used every try). */
export async function finishedDaily(db: DbOrTx, userId: string, day: string) {
  const [progress] = await db
    .select({ completedAt: dailyProgress.completedAt })
    .from(dailyProgress)
    .where(and(eq(dailyProgress.day, day), eq(dailyProgress.userId, userId)));
  return !!progress?.completedAt;
}

/** Only public puzzle state and this user's own attempts. */
export async function getDailyState(db: DbOrTx, userId: string, day: string) {
  const challenge = await ensureDailyChallenge(db, day);
  const [progress] = await db
    .select()
    .from(dailyProgress)
    .where(and(eq(dailyProgress.day, day), eq(dailyProgress.userId, userId)));
  const done = completed(progress);
  const guesses = progress?.guesses ?? [];
  return {
    day,
    kind: challenge.kind,
    subject: challenge.subject,
    clues:
      challenge.kind === "clues" ? challenge.clues.slice(0, Math.min(guesses.length + 1, 6)) : [],
    guesses: guesses.map((guess) => ({
      value: guess,
      marks: challenge.kind === "wordle" ? wordleMarks(challenge.answer, guess) : null,
    })),
    finished: done,
    solved: done && (progress?.points ?? 0) > 0,
    points: progress?.points ?? 0,
    answer: done ? challenge.answer : null,
    coverSrc: challenge.kind === "cover" ? `/daily/cover?day=${day}` : null,
  };
}

export async function submitDailyGuess(db: Db, userId: string, day: string, rawGuess: string) {
  const challenge = await ensureDailyChallenge(db, day);
  const guess = rawGuess.trim().slice(0, 100);
  if (challenge.kind === "audio")
    throw new CoreError("invalid", "Audio puzzles are not available yet");
  if (challenge.kind === "wordle" && !/^[a-zA-Z]{5}$/.test(guess)) {
    throw new CoreError("invalid", "Enter a five-letter word");
  }
  if (challenge.kind !== "wordle" && normalizeAnswer(guess).length < 2) {
    throw new CoreError("invalid", "Enter a game or character name");
  }

  return db.transaction(async (tx) => {
    await tx.insert(dailyProgress).values({ day, userId }).onConflictDoNothing();
    const [progress] = await tx
      .select()
      .from(dailyProgress)
      .where(and(eq(dailyProgress.day, day), eq(dailyProgress.userId, userId)))
      .for("update");
    if (!progress || progress.completedAt)
      throw new CoreError("invalid", "This puzzle is already finished");
    if (progress.guesses.some((previous) => normalizeAnswer(previous) === normalizeAnswer(guess))) {
      throw new CoreError("invalid", "You already tried that answer");
    }
    const guesses = [
      ...progress.guesses,
      challenge.kind === "wordle" ? guess.toUpperCase() : guess,
    ];
    const accepted = [challenge.answer, ...challenge.aliases].map(normalizeAnswer);
    const solved = accepted.includes(normalizeAnswer(guess));
    const finished = solved || guesses.length >= MAX_DAILY_GUESSES;
    await tx
      .update(dailyProgress)
      .set({
        guesses,
        points: solved ? pointsForAttempt(guesses.length) : 0,
        completedAt: finished ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(and(eq(dailyProgress.day, day), eq(dailyProgress.userId, userId)));
    return { solved, finished };
  });
}

function nextMonth(day: string) {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

/** Monthly totals; the personal board includes the viewer and people they follow. */
export async function dailyLeaderboards(
  db: DbOrTx,
  viewerId: string,
  day: string,
  options: SafetyOptions = {},
) {
  const month = `${day.slice(0, 7)}-01`;
  const end = nextMonth(day);
  const score = sql<number>`coalesce(sum(${dailyProgress.points}), 0)::integer`;
  const wins = sql<number>`count(*) filter (where ${dailyProgress.points} > 0)::integer`;
  const base = () =>
    db
      .select({
        id: users.id,
        handle: users.handle,
        name: users.name,
        image: users.image,
        points: score,
        wins,
      })
      .from(dailyProgress)
      .innerJoin(users, eq(users.id, dailyProgress.userId))
      .where(
        and(
          gte(dailyProgress.day, month),
          lt(dailyProgress.day, end),
          gt(dailyProgress.points, 0),
          notBlocked(viewerId, users.id, options),
        ),
      )
      .groupBy(users.id)
      .orderBy(desc(score), desc(wins), asc(users.handle));
  const followed = await db
    .select({ id: follows.followedId })
    .from(follows)
    .where(eq(follows.followerId, viewerId));
  const ids = [viewerId, ...followed.map((row) => row.id)];
  const [global, following] = await Promise.all([
    base().limit(5),
    db
      .select({
        id: users.id,
        handle: users.handle,
        name: users.name,
        image: users.image,
        points: score,
        wins,
      })
      .from(dailyProgress)
      .innerJoin(users, eq(users.id, dailyProgress.userId))
      .where(
        and(
          gte(dailyProgress.day, month),
          lt(dailyProgress.day, end),
          gt(dailyProgress.points, 0),
          inArray(users.id, ids),
          notBlocked(viewerId, users.id, options),
        ),
      )
      .groupBy(users.id)
      .orderBy(desc(score), desc(wins), asc(users.handle))
      .limit(50),
  ]);
  return { global, following, month };
}

export type DailyPatternRow = Mark[] | "miss" | "hit";

/**
 * How the people a user follows did on one day's puzzle, best first. Never their guesses: only
 * how many tries they used and, once the viewer has finished too, the pattern of each try
 * (Wordle colours without the letters, or a miss/hit per try), like a shared Wordle grid.
 */
export async function dailyFriendsToday(
  db: DbOrTx,
  viewerId: string,
  day: string,
  safety: SafetyOptions = {},
) {
  const [challenge] = await db.select().from(dailyChallenges).where(eq(dailyChallenges.day, day));
  if (!challenge) return [];
  const rows = await db
    .select({
      id: users.id,
      handle: users.handle,
      name: users.name,
      image: users.image,
      guesses: dailyProgress.guesses,
      points: dailyProgress.points,
      completedAt: dailyProgress.completedAt,
    })
    .from(follows)
    .innerJoin(
      dailyProgress,
      and(eq(dailyProgress.userId, follows.followedId), eq(dailyProgress.day, day)),
    )
    .innerJoin(users, eq(users.id, follows.followedId))
    .where(
      and(
        eq(follows.followerId, viewerId),
        notBlocked(viewerId, users.id, safety),
        gt(sql`cardinality(${dailyProgress.guesses})`, 0),
      ),
    )
    .orderBy(desc(dailyProgress.points), asc(users.handle))
    .limit(50);
  const viewerDone = await finishedDaily(db, viewerId, day);
  const accepted = [challenge.answer, ...challenge.aliases].map(normalizeAnswer);
  return rows.map(({ guesses, points, completedAt, ...person }) => ({
    ...person,
    tries: guesses.length,
    finished: !!completedAt,
    solved: !!completedAt && points > 0,
    points,
    pattern: viewerDone
      ? guesses.map(
          (guess): DailyPatternRow =>
            challenge.kind === "wordle"
              ? wordleMarks(challenge.answer, guess)
              : accepted.includes(normalizeAnswer(guess))
                ? "hit"
                : "miss",
        )
      : null,
  }));
}
