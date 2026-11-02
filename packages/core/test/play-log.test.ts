import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { draftForDay } from "../src/daily-content.ts";
import {
  finishedDaily,
  getSave,
  getStatus,
  listGamesToLog,
  logPlaySession,
  logSave,
  playRhythm,
  setStatus,
  submitDailyGuess,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

describe("logPlaySession", () => {
  it("starts a save the first time, then keeps adding to it", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);

    const first = await logPlaySession(db, user.id, {
      gameId: game.id,
      playedOn: daysAgo(2),
      minutes: 90,
      note: "Reached the first town",
    });
    expect(first.started).toBe(true);
    expect(await getStatus(db, user.id, game.id)).toBe("playing");

    const second = await logPlaySession(db, user.id, { gameId: game.id, playedOn: today() });
    expect(second).toMatchObject({ saveId: first.saveId, started: false });

    const save = await getSave(db, first.saveId);
    expect(save?.startedOn).toBe(daysAgo(2));
    expect(save?.sessions.map((s) => s.minutes)).toEqual(expect.arrayContaining([90, null]));
  });

  it("files a late entry under a run just finished, and starts a replay after that", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    const { id: finished } = await logSave(db, user.id, {
      gameId: game.id,
      status: "finished",
      finishedOn: daysAgo(3),
    });

    const late = await logPlaySession(db, user.id, { gameId: game.id, playedOn: daysAgo(4) });
    expect(late).toMatchObject({ saveId: finished, started: false });
    // A late entry doesn't reopen a finished game.
    expect(await getStatus(db, user.id, game.id)).toBe("finished");

    const { id: old } = await logSave(db, user.id, {
      gameId: (await insertGame(db)).id,
      status: "finished",
      finishedOn: daysAgo(60),
    });
    expect(old).toBeTruthy();
    const other = await insertGame(db);
    await logSave(db, user.id, { gameId: other.id, status: "finished", finishedOn: daysAgo(60) });
    const replay = await logPlaySession(db, user.id, { gameId: other.id, playedOn: today() });
    expect(replay.started).toBe(true);
    expect((await getSave(db, replay.saveId))?.isReplay).toBe(true);
  });

  it("only takes real games and sensible dates", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await expect(
      logPlaySession(db, user.id, { gameId: crypto.randomUUID(), playedOn: today() }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      logPlaySession(db, user.id, { gameId: game.id, playedOn: "2999-01-01" }),
    ).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("listGamesToLog", () => {
  it("lists games in progress, Playing first, then the most recently played", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    const [marked, played, stale, finished] = await Promise.all([
      insertGame(db, { title: "Marked Playing" }),
      insertGame(db, { title: "Played Yesterday" }),
      insertGame(db, { title: "Played Long Ago" }),
      insertGame(db, { title: "Finished Long Ago" }),
    ]);
    await setStatus(db, user.id, marked.id, "playing");
    await logPlaySession(db, user.id, { gameId: played.id, playedOn: daysAgo(1), minutes: 60 });
    await logPlaySession(db, user.id, { gameId: played.id, playedOn: today(), minutes: 30 });
    await setStatus(db, user.id, played.id, "paused");
    await logPlaySession(db, user.id, { gameId: stale.id, playedOn: daysAgo(200) });
    await setStatus(db, user.id, stale.id, "dropped");
    await logSave(db, user.id, {
      gameId: finished.id,
      status: "finished",
      finishedOn: daysAgo(300),
    });
    // Someone else's sessions don't count.
    await logPlaySession(db, other.id, { gameId: stale.id, playedOn: today() });

    const games = await listGamesToLog(db, user.id);
    expect(games.map((g) => g.title)).toEqual(["Marked Playing", "Played Yesterday"]);
    expect(games[1]).toMatchObject({ minutes: 90, sessions: 2, lastPlayedOn: today() });
    expect(games[0]).toMatchObject({ playing: true, sessions: 0, lastPlayedOn: null });
  });
});

describe("finishedDaily", () => {
  it("is false until the day's puzzle is solved or out of tries", async () => {
    const day = "2026-10-06"; // a word puzzle, which needs no game in the catalogue
    expect(draftForDay(day).kind).toBe("wordle");
    const user = await insertUser(db);
    expect(await finishedDaily(db, user.id, day)).toBe(false);
    for (const guess of ["AAAAA", "BBBBB", "CCCCC", "DDDDD", "EEEEE"]) {
      await submitDailyGuess(db, user.id, day, guess);
    }
    expect(await finishedDaily(db, user.id, day)).toBe(false);
    await submitDailyGuess(db, user.id, day, "FFFFF");
    expect(await finishedDaily(db, user.id, day)).toBe(true);
  });
});

describe("playRhythm", () => {
  it("counts the streak up to today or yesterday, and this week's time", async () => {
    const user = await insertUser(db);
    const [a, b] = await Promise.all([insertGame(db), insertGame(db)]);
    const day = (n: number) =>
      new Date(Date.parse("2026-03-10") - n * 86_400_000).toISOString().slice(0, 10);
    // Yesterday, the day before (two games) and three days ago; a gap; then ten days ago.
    for (const [game, n, minutes] of [
      [a, 1, 60],
      [a, 2, 30],
      [b, 2, 45],
      [b, 3, null],
      [a, 10, 120],
    ] as const) {
      await logPlaySession(db, user.id, { gameId: game.id, playedOn: day(n), minutes });
    }
    expect(await playRhythm(db, user.id, "2026-03-10")).toEqual({
      streak: 3,
      weekMinutes: 135,
      weekSessions: 4,
    });
    // Two days without playing ends it.
    expect((await playRhythm(db, user.id, "2026-03-12")).streak).toBe(0);
    // A session today extends it.
    await logPlaySession(db, user.id, { gameId: b.id, playedOn: "2026-03-10", minutes: 15 });
    expect((await playRhythm(db, user.id, "2026-03-10")).streak).toBe(4);
  });
});
