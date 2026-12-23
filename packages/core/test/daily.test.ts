import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { draftForDay } from "../src/daily-content.ts";
import {
  blockUser,
  dailyFriendsToday,
  dailyLeaderboards,
  ensureDailyChallenge,
  follow,
  getDailyState,
  isValidDay,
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
