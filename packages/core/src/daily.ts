import type { Db, DbOrTx } from "@memcard/db";
import { dailyChallenges, dailyProgress, follows, games, users } from "@memcard/db/schema";
import { and, asc, desc, eq, gt, gte, inArray, lt, sql } from "drizzle-orm";
import { draftForDay } from "./daily-content.ts";
import { CoreError } from "./errors.ts";
import { notBlocked, type SafetyOptions } from "./safety.ts";

export const MAX_DAILY_GUESSES = 6;
export type DailyKind = "wordle" | "clues" | "cover" | "audio";
type Mark = "correct" | "present" | "absent";
type Challenge = typeof dailyChallenges.$inferSelect;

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

/**
 * The day's puzzle with everything in it, the answer too, and the game behind it. For the server:
 * people get what `getDailyState` and `playAsVisitor` make of it.
 */
export async function getDailyPuzzle(db: DbOrTx, day: string) {
  const { kind, subject, answer, aliases, clues, coverUrl, gameId } = await ensureDailyChallenge(
    db,
    day,
  );
  const [game] = gameId
    ? await db
        .select({ slug: games.slug, title: games.title })
        .from(games)
        .where(eq(games.id, gameId))
    : [];
  return { day, kind, subject, answer, aliases, clues, coverUrl, game: game ?? null };
}
export type DailyPuzzle = Awaited<ReturnType<typeof getDailyPuzzle>>;

/** How far someone is with a puzzle. */
interface Progress {
  guesses: string[];
  finished: boolean;
  points: number;
}
const NOT_STARTED: Progress = { guesses: [], finished: false, points: 0 };

/** What one more guess leads to. Says why when it can't be one. */
function takeGuess(
  puzzle: Pick<Challenge, "kind" | "answer" | "aliases">,
  { guesses: previous, finished }: Progress,
  raw: string,
): Progress {
  if (finished) throw new CoreError("invalid", "This puzzle is already finished");
  if (puzzle.kind === "audio")
    throw new CoreError("invalid", "Audio puzzles are not available yet");
  const guess = raw.trim().slice(0, 100);
  const said = normalizeAnswer(guess);
  if (puzzle.kind === "wordle" && !/^[a-zA-Z]{5}$/.test(guess)) {
    throw new CoreError("invalid", "Enter a five-letter word");
  }
  if (puzzle.kind !== "wordle" && said.length < 2) {
    throw new CoreError("invalid", "Enter a game or character name");
  }
  if (previous.some((other) => normalizeAnswer(other) === said)) {
    throw new CoreError("invalid", "You already tried that answer");
  }
  const guesses = [...previous, puzzle.kind === "wordle" ? guess.toUpperCase() : guess];
  const solved = [puzzle.answer, ...puzzle.aliases].map(normalizeAnswer).includes(said);
  return {
    guesses,
    finished: solved || guesses.length >= MAX_DAILY_GUESSES,
    points: solved ? pointsForAttempt(guesses.length) : 0,
  };
}

/** What someone may know after their guesses: never the answer, or its game, before the end. */
function dailyState(puzzle: DailyPuzzle, { guesses, finished, points }: Progress) {
  return {
    day: puzzle.day,
    kind: puzzle.kind,
    subject: puzzle.subject,
    clues: puzzle.kind === "clues" ? puzzle.clues.slice(0, Math.min(guesses.length + 1, 6)) : [],
    guesses: guesses.map((guess) => ({
      value: guess,
      marks: puzzle.kind === "wordle" ? wordleMarks(puzzle.answer, guess) : null,
    })),
    finished,
    solved: finished && points > 0,
    points,
    answer: finished ? puzzle.answer : null,
    game: finished ? puzzle.game : null,
    coverSrc: puzzle.kind === "cover" ? `/daily/cover?day=${puzzle.day}` : null,
  };
}
export type DailyState = ReturnType<typeof dailyState>;

/**
 * The puzzle for someone without an account, after the guesses their browser remembers. What those
 * show is worked out from the start each time, and nothing is saved.
 */
export function playAsVisitor(puzzle: DailyPuzzle, guesses: string[]) {
  return dailyState(
    puzzle,
    guesses.reduce<Progress>((progress, guess) => takeGuess(puzzle, progress, guess), NOT_STARTED),
  );
}

/**
 * Gives a player the guesses they made today before signing in, unless they've started the puzzle
 * with their account already. Returns whether they got them.
 */
export async function keepVisitorGuesses(db: Db, userId: string, day: string, guesses: string[]) {
  if (guesses.length === 0) return false;
  const puzzle = await getDailyPuzzle(db, day);
  const { points, ...played } = playAsVisitor(puzzle, guesses);
  const kept = await db
    .insert(dailyProgress)
    .values({
      day,
      userId,
      guesses: played.guesses.map(({ value }) => value),
      points,
      completedAt: played.finished ? new Date() : null,
    })
    .onConflictDoNothing()
    .returning({ day: dailyProgress.day });
  return kept.length > 0;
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
  const [puzzle, [progress]] = await Promise.all([
    getDailyPuzzle(db, day),
    db
      .select()
      .from(dailyProgress)
      .where(and(eq(dailyProgress.day, day), eq(dailyProgress.userId, userId))),
  ]);
  if (!progress) return dailyState(puzzle, NOT_STARTED);
  const { guesses, points, completedAt } = progress;
  return dailyState(puzzle, { guesses, points, finished: !!completedAt });
}

export async function submitDailyGuess(db: Db, userId: string, day: string, rawGuess: string) {
  const challenge = await ensureDailyChallenge(db, day);
  return db.transaction(async (tx) => {
    await tx.insert(dailyProgress).values({ day, userId }).onConflictDoNothing();
    const [progress] = await tx
      .select()
      .from(dailyProgress)
      .where(and(eq(dailyProgress.day, day), eq(dailyProgress.userId, userId)))
      .for("update");
    if (!progress) throw new Error("Daily progress could not be created");
    const { guesses, points, finished } = takeGuess(
      challenge,
      { ...progress, finished: !!progress.completedAt },
      rawGuess,
    );
    await tx
      .update(dailyProgress)
      .set({
        guesses,
        points,
        completedAt: finished ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(and(eq(dailyProgress.day, day), eq(dailyProgress.userId, userId)));
    return { solved: points > 0, finished };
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
