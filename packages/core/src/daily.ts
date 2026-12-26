import type { Db, DbOrTx } from "@memcard/db";
import {
  dailyChallenges,
  dailyProgress,
  follows,
  gameSeries,
  games,
  users,
} from "@memcard/db/schema";
import { and, asc, desc, eq, gt, gte, inArray, lt, lte, ne, sql } from "drizzle-orm";
import { coverOpening, draftForDay } from "./daily-content.ts";
import { CoreError, isCoreError } from "./errors.ts";
import { dayAfter } from "./release-dates.ts";
import { notBlocked, type SafetyOptions } from "./safety.ts";

export const MAX_DAILY_GUESSES = 6;
export type DailyKind = "wordle" | "clues" | "cover" | "audio";
type Mark = "correct" | "present" | "absent";
type Challenge = typeof dailyChallenges.$inferSelect;

/** The day of the first puzzle. */
export const FIRST_DAILY = "2026-10-04";

export function utcDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function isValidDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && utcDay(date) === day;
}

/** Whether a day has had its puzzle, or has it now: nobody plays one before its day. */
export function dailyIsOut(day: string, now = new Date()) {
  return isValidDay(day) && day >= FIRST_DAILY && day <= utcDay(now);
}

const NUMERALS = "i ii iii iv v vi vii viii ix x xi xii xiii xiv xv xvi".split(" ");
/** What only says which edition of a game it is. */
const EDITION =
  / ((game of the year|goty|[a-z]+) edition|remastered|directors cut|game of the year|goty)$/;

/**
 * An answer as the puzzle compares it, so that what counts is knowing it: "dark souls 3" is Dark
 * Souls III, "last of us" is The Last of Us, and any edition of a game is that game.
 */
export function normalizeAnswer(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replaceAll("&", " and ")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => (NUMERALS.includes(word) ? `${NUMERALS.indexOf(word) + 1}` : word))
    .join(" ")
    .replace(/^(the|an?) (?=.)/, "")
    .replace(EDITION, "")
    .replaceAll(" ", "");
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
  const [[game], series] = gameId
    ? await Promise.all([
        db.select({ slug: games.slug, title: games.title }).from(games).where(eq(games.id, gameId)),
        subject === "game" ? titlesInItsSeries(db, gameId) : [],
      ])
    : [[], []];
  return { day, kind, subject, answer, aliases, clues, coverUrl, game: game ?? null, series };
}
export type DailyPuzzle = Awaited<ReturnType<typeof getDailyPuzzle>>;

/** What the other games of its series are called. Mario has hundreds: the best known are enough. */
async function titlesInItsSeries(db: DbOrTx, gameId: string) {
  const itsSeries = db
    .select({ id: gameSeries.seriesId })
    .from(gameSeries)
    .where(eq(gameSeries.gameId, gameId));
  const others = await db
    .select({ title: games.title })
    .from(gameSeries)
    .innerJoin(games, eq(games.id, gameSeries.gameId))
    .where(and(inArray(gameSeries.seriesId, itsSeries), ne(games.id, gameId)))
    .groupBy(games.id)
    .orderBy(desc(games.popularity), asc(games.id))
    .limit(300);
  return others.map(({ title }) => title);
}

type Names = Pick<Challenge, "answer" | "aliases">;
const accepts = ({ answer, aliases }: Names, guess: string) =>
  [answer, ...aliases].map(normalizeAnswer).includes(normalizeAnswer(guess));

/** Whether someone who has finished got it right: only their last guess can be the answer. */
const solvedBy = (puzzle: Names, guesses: string[]) => accepts(puzzle, guesses.at(-1) ?? "");

/** "close": it's another game of the same series. */
export type DailyTry = "hit" | "close" | "miss";

function howClose(puzzle: DailyPuzzle, guess: string): DailyTry {
  if (accepts(puzzle, guess)) return "hit";
  return puzzle.series.map(normalizeAnswer).includes(normalizeAnswer(guess)) ? "close" : "miss";
}

/** How far someone is with a puzzle. The points are for solving it on its day. */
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
  const solved = accepts(puzzle, guess);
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
      how: howClose(puzzle, guess),
    })),
    finished,
    solved: finished && solvedBy(puzzle, guesses),
    points,
    answer: finished ? puzzle.answer : null,
    game: finished ? puzzle.game : null,
    coverSrc: puzzle.kind === "cover" ? `/daily/cover?day=${puzzle.day}` : null,
    /** The parts of the cover that are open: one more with each guess, its title last. */
    open:
      puzzle.kind === "cover" ? coverOpening(puzzle.game?.slug).slice(0, guesses.length + 1) : [],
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

/** What a puzzle is worth: its points on its day, and nothing after that. */
const earned = (points: number, day: string, now: Date) => (day < utcDay(now) ? 0 : points);

/**
 * Gives a player the puzzles they played before signing in, unless they've started them with their
 * account already. Returns how many they got.
 */
export async function keepVisitorGuesses(
  db: Db,
  userId: string,
  played: { day: string; guesses: string[] }[],
  now = new Date(),
) {
  const kept = await Promise.all(
    played.map(async ({ day, guesses }) => {
      if (guesses.length === 0 || !dailyIsOut(day, now)) return [];
      try {
        const state = playAsVisitor(await getDailyPuzzle(db, day), guesses);
        return {
          day,
          userId,
          guesses: state.guesses.map(({ value }) => value),
          points: earned(state.points, day, now),
          completedAt: state.finished ? now : null,
        };
      } catch (error) {
        // Not something our page would have kept.
        if (isCoreError(error)) return [];
        throw error;
      }
    }),
  );
  const rows = kept.flat();
  if (rows.length === 0) return 0;
  const given = await db
    .insert(dailyProgress)
    .values(rows)
    .onConflictDoNothing()
    .returning({ day: dailyProgress.day });
  return given.length;
}

/** Whether the user has finished the day's puzzle (solved it or used every try). */
export async function finishedDaily(db: DbOrTx, userId: string, day: string) {
  const [progress] = await db
    .select({ completedAt: dailyProgress.completedAt })
    .from(dailyProgress)
    .where(and(eq(dailyProgress.day, day), eq(dailyProgress.userId, userId)));
  return !!progress?.completedAt;
}

export interface DailyRecord {
  /** Puzzles played to the end on their own day, up to `day`, and how many of them were solved. */
  played: number;
  solved: number;
  /** Days in a row, up to `day` or, while there's still time to play, the day before. */
  streak: number;
  /** The most days in a row ever. */
  best: number;
  /** Whether the puzzle of `day` is one of them. */
  finished: boolean;
}

/**
 * How a player has been doing, day by day. One counts once its puzzle is finished, solved or not,
 * if that was on its day: the ones played later are for the fun of it.
 */
export async function getDailyRecord(
  db: DbOrTx,
  userId: string,
  day: string,
): Promise<DailyRecord> {
  // Counting back from the last day, day + position is the same for all the days of a run.
  const [record] = await db.execute<{
    played: number;
    solved: number;
    streak: number;
    best: number;
    finished: boolean;
  }>(sql`
    with days as (
      select ${dailyProgress.day} as day, ${dailyProgress.points} > 0 as solved,
             ${dailyProgress.day} + (row_number() over (order by ${dailyProgress.day} desc))::int as run
        from ${dailyProgress}
       where ${and(
         eq(dailyProgress.userId, userId),
         sql`${dailyProgress.completedAt} < (${dailyProgress.day} + 1)::timestamp at time zone 'UTC'`,
         sql`${dailyProgress.day} <= ${day}::date`,
       )}
    ), runs as (
      select count(*)::int as days, count(*) filter (where solved)::int as solved, max(day) as last
        from days group by run
    )
    select coalesce(sum(days), 0)::int as played,
           coalesce(sum(solved), 0)::int as solved,
           coalesce(max(days) filter (where last >= ${day}::date - 1), 0)::int as streak,
           coalesce(max(days), 0)::int as best,
           coalesce(bool_or(last = ${day}::date), false) as finished
      from runs`);
  if (!record) throw new Error("The daily record is always one row");
  return record;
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

/** Saves a guess. A puzzle finished after its day gives no points. */
export async function submitDailyGuess(
  db: Db,
  userId: string,
  day: string,
  rawGuess: string,
  now = new Date(),
) {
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
        points: earned(points, day, now),
        completedAt: finished ? now : null,
        updatedAt: now,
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

export interface DailyInCalendar {
  day: string;
  asks: ReturnType<typeof dailyAsks>;
}

/** Every puzzle there has been, today's first, and what each asks for. */
export async function listDailies(db: DbOrTx, now = new Date()): Promise<DailyInCalendar[]> {
  const today = utcDay(now);
  // What was asked is what's stored; the days nobody has opened yet are still to be drawn.
  const asked = await db
    .select({
      day: dailyChallenges.day,
      kind: dailyChallenges.kind,
      subject: dailyChallenges.subject,
    })
    .from(dailyChallenges)
    .where(and(gte(dailyChallenges.day, FIRST_DAILY), lte(dailyChallenges.day, today)));
  const stored = new Map(
    asked.map(({ day, kind, subject }) => [day, kind === "cover" ? kind : subject] as const),
  );
  const days: DailyInCalendar[] = [];
  for (let day = today; day >= FIRST_DAILY; day = dayAfter(day, -1)) {
    days.push({ day, asks: stored.get(day) ?? dailyAsks(day) });
  }
  return days;
}

/** How someone did with a day's puzzle. */
export interface DailyResult {
  day: string;
  tries: number;
  /** Null: they've started it, and it isn't over. */
  solved: boolean | null;
}

/** Every puzzle a player has started, whenever they played it. */
export async function listDailyResults(db: DbOrTx, userId: string): Promise<DailyResult[]> {
  const rows = await db
    .select({
      day: dailyProgress.day,
      guesses: dailyProgress.guesses,
      completedAt: dailyProgress.completedAt,
      answer: dailyChallenges.answer,
      aliases: dailyChallenges.aliases,
    })
    .from(dailyProgress)
    .innerJoin(dailyChallenges, eq(dailyChallenges.day, dailyProgress.day))
    .where(eq(dailyProgress.userId, userId))
    .orderBy(desc(dailyProgress.day));
  return rows.map(({ day, guesses, completedAt, ...names }) => ({
    day,
    tries: guesses.length,
    solved: completedAt ? solvedBy(names, guesses) : null,
  }));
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

export type DailyPatternRow = Mark[] | DailyTry;

/**
 * How the people a user follows did on one day's puzzle, best first. Never their guesses: only
 * how many tries they used and, once the viewer has finished too, the pattern of each try
 * (Wordle colours without the letters, or how close each try was), like a shared Wordle grid.
 */
export async function listDailyFriends(
  db: DbOrTx,
  viewerId: string,
  day: string,
  safety: SafetyOptions = {},
) {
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
  if (rows.length === 0) return [];
  const [puzzle, finished] = await Promise.all([
    getDailyPuzzle(db, day),
    finishedDaily(db, viewerId, day),
  ]);
  return rows.map(({ guesses, points, completedAt, ...person }) => ({
    ...person,
    tries: guesses.length,
    finished: !!completedAt,
    solved: !!completedAt && solvedBy(puzzle, guesses),
    points,
    pattern: finished
      ? guesses.map(
          (guess): DailyPatternRow =>
            puzzle.kind === "wordle" ? wordleMarks(puzzle.answer, guess) : howClose(puzzle, guess),
        )
      : null,
  }));
}
