import { dailyChallenges, dailyProgress, gameSeries, series } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { coverOpening, draftForDay } from "../src/daily-content.ts";
import {
  blockUser,
  dailyFriendsToday,
  dailyLeaderboards,
  ensureDailyChallenge,
  follow,
  getDailyPuzzle,
  getDailyRecord,
  getDailyState,
  isValidDay,
  keepVisitorGuesses,
  playAsVisitor,
  pointsForAttempt,
  submitDailyGuess,
  wordleMarks,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

describe("daily puzzles", () => {
  it("validates UTC dates and repeated-letter Wordle feedback", () => {
    expect(isValidDay("2026-02-29")).toBe(false);
    expect(isValidDay("2028-02-29")).toBe(true);
    expect(isValidDay("not-a-date")).toBe(false);
    expect(wordleMarks("LEVEL", "LEELE")).toEqual([
      "correct",
      "correct",
      "present",
      "present",
      "absent",
    ]);
    expect(pointsForAttempt(1)).toBe(60);
    expect(pointsForAttempt(6)).toBe(10);
  });

  it("keeps a shared word answer private, scores once, and ranks followed people", async () => {
    const day = "2026-10-06";
    const draft = draftForDay(day);
    expect(draft.kind).toBe("wordle");
    if (draft.kind !== "wordle") return;
    const me = await insertUser(db);
    const friend = await insertUser(db);
    await follow(db, me.id, friend.id);
    const first = await getDailyState(db, me.id, day);
    expect(first.answer).toBeNull();
    expect(first.guesses).toEqual([]);
    await submitDailyGuess(db, me.id, day, "AAAAA");
    await expect(submitDailyGuess(db, me.id, day, "AAAAA")).rejects.toThrow();
    await submitDailyGuess(db, me.id, day, draft.answer);
    const result = await getDailyState(db, me.id, day);
    expect(result.finished).toBe(true);
    expect(result.solved).toBe(true);
    expect(result.points).toBe(50);
    expect(result.answer).toBe(draft.answer);
    await expect(submitDailyGuess(db, me.id, day, "BBBBB")).rejects.toThrow();
    await submitDailyGuess(db, friend.id, day, draft.answer);
    const boards = await dailyLeaderboards(db, me.id, day);
    expect(boards.global.map((row) => row.id)).toEqual([friend.id, me.id]);
    expect(boards.following.map((row) => row.id)).toEqual([friend.id, me.id]);
    await blockUser(db, friend.id, me.id);
    const blocked = await dailyLeaderboards(db, me.id, day);
    expect(blocked.global.map((row) => row.id)).toEqual([me.id]);
  });

  it("uses a catalogue cover and progressively reveals written clues", async () => {
    const user = await insertUser(db);
    const coverDay = "2026-10-05";
    const coverDraft = draftForDay(coverDay);
    expect(coverDraft.kind).toBe("cover");
    if (coverDraft.kind !== "cover") return;
    await insertGame(db, {
      slug: coverDraft.gameSlug,
      title: "Known Game",
      coverUrl: "/covers/known-game.webp",
    });
    const cover = await ensureDailyChallenge(db, coverDay);
    expect(cover.coverUrl).toBe("/covers/known-game.webp");
    expect((await getDailyState(db, user.id, coverDay)).answer).toBeNull();
    await submitDailyGuess(db, user.id, coverDay, "Known Game");
    expect((await getDailyState(db, user.id, coverDay)).points).toBe(60);

    const clueDay = "2026-10-04";
    const clueDraft = draftForDay(clueDay);
    expect(clueDraft.kind).toBe("clues");
    if (clueDraft.kind !== "clues") return;
    await insertGame(db, { slug: clueDraft.gameSlug });
    expect((await getDailyState(db, user.id, clueDay)).clues).toHaveLength(1);
    await submitDailyGuess(db, user.id, clueDay, "Wrong answer");
    expect((await getDailyState(db, user.id, clueDay)).clues).toHaveLength(2);
  });

  it("says when a guess is another game of the same series, and opens a cover part by part", async () => {
    const day = "2026-10-05";
    const draft = draftForDay(day);
    if (draft.kind !== "cover") return;
    const me = await insertUser(db);
    const friend = await insertUser(db);
    await follow(db, me.id, friend.id);
    const answer = await insertGame(db, { slug: draft.gameSlug, title: "Star Quest II" });
    const [first, unrelated] = [
      await insertGame(db, { title: "Star Quest" }),
      await insertGame(db, { title: "Moon Quest" }),
    ];
    const [saga] = await db
      .insert(series)
      .values({ slug: "star-quest", name: "Star Quest" })
      .returning();
    if (!saga) throw new Error("No series");
    await db.insert(gameSeries).values([
      { gameId: answer.id, seriesId: saga.id },
      { gameId: first.id, seriesId: saga.id },
    ]);
    const puzzle = await getDailyPuzzle(db, day);
    const opening = coverOpening(draft.gameSlug);
    expect(playAsVisitor(puzzle, []).open).toEqual(opening.slice(0, 1));

    for (const guess of [unrelated.title, "star quest 1", "The Star Quest", "Star Quest 2"])
      await submitDailyGuess(db, friend.id, day, guess).catch((error) =>
        expect(error).toMatchObject({ message: "You already tried that answer" }),
      );
    const state = await getDailyState(db, friend.id, day);
    expect(state.guesses.map(({ value, how }) => [value, how])).toEqual([
      ["Moon Quest", "miss"],
      ["star quest 1", "miss"],
      ["The Star Quest", "close"],
      ["Star Quest 2", "hit"],
    ]);
    expect(state).toMatchObject({ solved: true, points: 30, open: opening.slice(0, 5) });
    // The titles of the series would be a hint too many before that.
    expect(state).not.toHaveProperty("series");

    await submitDailyGuess(db, me.id, day, "Star Quest II");
    expect((await dailyFriendsToday(db, me.id, day))[0]?.pattern).toEqual([
      "miss",
      "miss",
      "close",
      "hit",
    ]);
  });

  it("counts the days in a row that a player finished, solved or not", async () => {
    const me = await insertUser(db);
    const other = await insertUser(db);
    const days = ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-05", "2026-10-06"];
    const today = "2026-10-07";
    const none = { played: 0, solved: 0, streak: 0, best: 0, finished: false };
    expect(await getDailyRecord(db, me.id, today)).toEqual(none);
    await db.insert(dailyChallenges).values(
      [...days, today, "2026-10-08"].map((day) => ({
        day,
        kind: "wordle" as const,
        subject: "word" as const,
        answer: "PIXEL",
      })),
    );
    const played = (day: string, points: number, userId = me.id) =>
      db.insert(dailyProgress).values({ day, userId, points, completedAt: new Date() });
    for (const [i, day] of days.entries()) await played(day, i === 1 ? 0 : 50);
    await played(today, 60, other.id);

    // Two days up to yesterday: today can still be the third.
    const soFar = { played: 5, solved: 4, streak: 2, best: 3, finished: false };
    expect(await getDailyRecord(db, me.id, today)).toEqual(soFar);
    // Started, but not finished.
    await db.insert(dailyProgress).values({ day: today, userId: me.id, guesses: ["AAAAA"] });
    expect(await getDailyRecord(db, me.id, today)).toEqual(soFar);
    // A day without playing, and it's over.
    expect(await getDailyRecord(db, me.id, "2026-10-08")).toEqual({ ...soFar, streak: 0 });
    // As it was on an earlier day.
    expect(await getDailyRecord(db, me.id, "2026-10-03")).toEqual({
      played: 3,
      solved: 2,
      streak: 3,
      best: 3,
      finished: true,
    });
    expect(await getDailyRecord(db, other.id, today)).toEqual({
      played: 1,
      solved: 1,
      streak: 1,
      best: 1,
      finished: true,
    });
  });

  it("lets someone without an account play, and tells them nothing before the end", async () => {
    const day = "2026-10-06";
    const draft = draftForDay(day);
    if (draft.kind !== "wordle") return;
    const word = await getDailyPuzzle(db, day);
    expect(playAsVisitor(word, [])).toMatchObject({ guesses: [], finished: false, answer: null });
    const wrong = playAsVisitor(word, ["zzzzz", "aaaaa"]);
    expect(wrong.guesses).toEqual([
      { value: "ZZZZZ", marks: wordleMarks(draft.answer, "ZZZZZ"), how: "miss" },
      { value: "AAAAA", marks: wordleMarks(draft.answer, "AAAAA"), how: "miss" },
    ]);
    expect(JSON.stringify(wrong)).not.toContain(draft.answer);
    expect(playAsVisitor(word, ["zzzzz", draft.answer])).toMatchObject({
      finished: true,
      solved: true,
      points: 50,
      answer: draft.answer,
    });
    // The rules are the ones players have.
    expect(() => playAsVisitor(word, ["abc"])).toThrow("five-letter");
    expect(() => playAsVisitor(word, ["zzzzz", "ZZZZZ"])).toThrow("already tried");
    expect(() => playAsVisitor(word, [draft.answer, "zzzzz"])).toThrow("already finished");
    const six = ["AAAAA", "BBBBB", "CCCCC", "DDDDD", "FFFFF", "GGGGG"];
    expect(playAsVisitor(word, six)).toMatchObject({ finished: true, solved: false, points: 0 });

    const clueDay = "2026-10-04";
    const clueDraft = draftForDay(clueDay);
    if (clueDraft.kind !== "clues") return;
    const game = await insertGame(db, { slug: clueDraft.gameSlug, title: "The game behind it" });
    const clues = await getDailyPuzzle(db, clueDay);
    const started = playAsVisitor(clues, ["Something else"]);
    expect(started.clues).toEqual(clueDraft.clues.slice(0, 2));
    // The game would give the answer away.
    expect(started.game).toBeNull();
    expect(playAsVisitor(clues, [clueDraft.answer]).game).toEqual({
      slug: game.slug,
      title: "The game behind it",
    });
  });

  it("gives new players the guesses they made before, never over their own", async () => {
    const day = "2026-10-06";
    const draft = draftForDay(day);
    if (draft.kind !== "wordle") return;
    const me = await insertUser(db);
    expect(await keepVisitorGuesses(db, me.id, day, [])).toBe(false);
    await expect(keepVisitorGuesses(db, me.id, day, ["no"])).rejects.toThrow("five-letter");
    expect(await keepVisitorGuesses(db, me.id, day, ["zzzzz", draft.answer])).toBe(true);
    expect(await getDailyState(db, me.id, day)).toMatchObject({
      finished: true,
      solved: true,
      points: 50,
      guesses: [{ value: "ZZZZZ" }, { value: draft.answer }],
    });
    expect((await dailyLeaderboards(db, me.id, day)).global[0]).toMatchObject({ points: 50 });

    // Half a puzzle goes on where it was.
    const other = await insertUser(db);
    expect(await keepVisitorGuesses(db, other.id, day, ["AAAAA"])).toBe(true);
    await submitDailyGuess(db, other.id, day, "BBBBB");
    expect(await keepVisitorGuesses(db, other.id, day, [draft.answer])).toBe(false);
    expect((await getDailyState(db, other.id, day)).guesses.map((g) => g.value)).toEqual([
      "AAAAA",
      "BBBBB",
    ]);
  });

  it("shows friends' results, and their grids without letters only once you've finished", async () => {
    const day = "2026-10-06";
    const draft = draftForDay(day);
    if (draft.kind !== "wordle") return;
    const me = await insertUser(db);
    const friend = await insertUser(db);
    const stranger = await insertUser(db);
    await follow(db, me.id, friend.id);
    await submitDailyGuess(db, friend.id, day, "AAAAA");
    await submitDailyGuess(db, friend.id, day, draft.answer);
    await submitDailyGuess(db, stranger.id, day, draft.answer);

    const before = await dailyFriendsToday(db, me.id, day);
    expect(before.map((row) => row.id)).toEqual([friend.id]);
    expect(before[0]).toMatchObject({ tries: 2, solved: true, finished: true, points: 50 });
    expect(before[0]?.pattern).toBeNull();
    expect(JSON.stringify(before)).not.toContain(draft.answer);

    await submitDailyGuess(db, me.id, day, draft.answer);
    const after = await dailyFriendsToday(db, me.id, day);
    expect(after[0]?.pattern).toEqual([
      wordleMarks(draft.answer, "AAAAA"),
      ["correct", "correct", "correct", "correct", "correct"],
    ]);
    expect(JSON.stringify(after)).not.toContain(draft.answer);
  });
});
