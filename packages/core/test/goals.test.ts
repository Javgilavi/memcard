import { connectedAccounts, libraryEntries, saves, yearGoals } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  blockUser,
  countFinishedInYear,
  exportAccountData,
  follow,
  getGoalProgress,
  getYearSummary,
  goalPace,
  goalYears,
  isGoalYear,
  listFinishedInYear,
  listFollowedGoals,
  listUndatedFinishes,
  listYearGoals,
  logSave,
  removeYearGoal,
  setFinishDate,
  setStatus,
  setYearGoal,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const JUNE = new Date("2026-06-15T12:00:00Z");
const DECEMBER = new Date("2026-12-20T12:00:00Z");

async function finish(userId: string, finishedOn: string, title?: string) {
  const game = await insertGame(db, title ? { title } : {});
  await logSave(db, userId, { gameId: game.id, finishedOn });
  return game;
}

describe("the years a goal can be set for", () => {
  it("are this one and, in December, the next", () => {
    expect(goalYears("2026-11-30")).toEqual([2026]);
    expect(goalYears("2026-12-01")).toEqual([2026, 2027]);
    expect(goalYears("2027-01-01")).toEqual([2027]);
  });

  it("have a page since goals began", () => {
    expect(isGoalYear(2025, "2027-06-01")).toBe(false);
    expect(isGoalYear(2026, "2027-06-01")).toBe(true);
    expect(isGoalYear(2027, "2027-06-01")).toBe(true);
    expect(isGoalYear(2028, "2027-06-01")).toBe(false);
    expect(isGoalYear(2028, "2027-12-01")).toBe(true);
    expect(isGoalYear(2026.5, "2027-06-01")).toBe(false);
  });
});

describe("goalPace", () => {
  const goal = (finished: number, target = 24) => ({ year: 2027, target, finished });

  it("expects nothing on the first day, and everything only once the year is over", () => {
    expect(goalPace(goal(0), "2027-01-01")).toEqual({ state: "even", by: 0, everyDays: 15 });
    expect(goalPace(goal(23), "2027-12-31")).toEqual({ state: "even", by: 0, everyDays: 1 });
    expect(goalPace(goal(23), "2028-01-01")).toEqual({ state: "over", by: 1, everyDays: null });
  });

  it("compares with finishing them evenly through the year", () => {
    // 181 days gone on 1 July: 11.9 of 24, so 11 are due.
    expect(goalPace(goal(11), "2027-07-01")).toEqual({ state: "even", by: 0, everyDays: 14 });
    expect(goalPace(goal(13), "2027-07-01")).toEqual({ state: "ahead", by: 2, everyDays: 16 });
    expect(goalPace(goal(8), "2027-07-01")).toEqual({ state: "behind", by: 3, everyDays: 11 });
  });

  it("says when it's reached, even past it, and how it starts", () => {
    expect(goalPace(goal(24), "2027-07-01")).toEqual({ state: "reached", by: 0, everyDays: null });
    expect(goalPace(goal(26), "2028-07-01")).toEqual({ state: "reached", by: 2, everyDays: null });
    expect(goalPace(goal(0), "2026-12-25")).toEqual({ state: "upcoming", by: 0, everyDays: 15 });
  });

  it("gives no pace when a game a day wouldn't do", () => {
    expect(goalPace(goal(0), "2027-12-30")).toEqual({ state: "behind", by: 23, everyDays: null });
  });

  it("counts the days of a leap year", () => {
    expect(goalPace({ year: 2028, target: 366, finished: 59 }, "2028-03-01")).toMatchObject({
      state: "behind",
      by: 1,
    });
  });
});

describe("a year's goal", () => {
  it("is set, changed and removed by its owner", async () => {
    const user = await insertUser(db);
    expect(await getGoalProgress(db, user.id, 2026)).toBeNull();
    await setYearGoal(db, user.id, 2026, 12, JUNE);
    await setYearGoal(db, user.id, 2026, 24, JUNE);
    expect(await getGoalProgress(db, user.id, 2026)).toEqual({
      year: 2026,
      target: 24,
      finished: 0,
    });
    await removeYearGoal(db, user.id, 2026);
    expect(await getGoalProgress(db, user.id, 2026)).toBeNull();
  });

  it("asks for a sensible number and an open year", async () => {
    const user = await insertUser(db);
    for (const target of [0, -3, 2.5, 1000, Number.NaN, undefined])
      await expect(setYearGoal(db, user.id, 2026, target, JUNE)).rejects.toMatchObject({
        code: "invalid",
        fields: { target: expect.any(String) },
      });
    await expect(setYearGoal(db, user.id, 2025, 12, JUNE)).rejects.toThrow(/can't be changed/);
    await expect(setYearGoal(db, user.id, 2027, 12, JUNE)).rejects.toThrow(/can't be changed/);
    await setYearGoal(db, user.id, 2027, 12, DECEMBER);
    await setYearGoal(db, user.id, 2026, 12, DECEMBER);
    expect(await listYearGoals(db, user.id)).toEqual([
      { year: 2027, target: 12, finished: 0 },
      { year: 2026, target: 12, finished: 0 },
    ]);
  });

  it("goes by the player's own calendar when we know it", async () => {
    const user = await insertUser(db);
    await db.insert(connectedAccounts).values({
      userId: user.id,
      provider: "steam",
      externalId: "76561190000000000",
      displayName: "Someone",
      timeZone: "Pacific/Auckland",
    });
    // Already 1 January in Auckland.
    const newYear = new Date("2026-12-31T12:00:00Z");
    await expect(setYearGoal(db, user.id, 2026, 12, newYear)).rejects.toThrow(/can't be changed/);
    await setYearGoal(db, user.id, 2027, 12, newYear);
  });

  it("counts each game finished in the year once, as Wrapped does", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    await setYearGoal(db, user.id, 2026, 3, JUNE);
    const replayed = await finish(user.id, "2026-01-01", "Played twice");
    await logSave(db, user.id, { gameId: replayed.id, finishedOn: "2026-05-02", isReplay: true });
    await finish(user.id, "2025-12-31", "The year before");
    await finish(other.id, "2026-02-02", "Someone else's");
    // Marked finished, or being played, without a finish date.
    const undated = await insertGame(db);
    await setStatus(db, user.id, undated.id, "finished");
    const playing = await insertGame(db);
    await logSave(db, user.id, { gameId: playing.id, status: "playing", startedOn: "2026-03-01" });

    expect(await getGoalProgress(db, user.id, 2026)).toMatchObject({ target: 3, finished: 1 });
    expect((await getYearSummary(db, user.id, 2026)).finished).toBe(1);
    expect(await countFinishedInYear(db, user.id, 2026)).toBe(1);
    expect(await countFinishedInYear(db, user.id, 2025)).toBe(1);
    expect(await countFinishedInYear(db, user.id, 2024)).toBe(0);
    await finish(user.id, "2026-04-04", "Second");
    expect(await getGoalProgress(db, user.id, 2026)).toMatchObject({ target: 3, finished: 2 });
  });

  it("lists the games in the order they were finished, keeping the latest when there are many", async () => {
    const user = await insertUser(db);
    await finish(user.id, "2026-05-02", "Third");
    const first = await finish(user.id, "2026-01-10", "First");
    await finish(user.id, "2026-02-10", "Second");
    // A replay later in the year doesn't move it.
    await logSave(db, user.id, { gameId: first.id, finishedOn: "2026-06-01", isReplay: true });

    const games = await listFinishedInYear(db, user.id, 2026);
    expect(games.map((g) => [g.title, g.finishedOn])).toEqual([
      ["First", "2026-01-10"],
      ["Second", "2026-02-10"],
      ["Third", "2026-05-02"],
    ]);
    const latest = await listFinishedInYear(db, user.id, 2026, 2);
    expect(latest.map((g) => g.title)).toEqual(["Second", "Third"]);
  });

  it("is in the data export, and goes with the account's other things", async () => {
    const user = await insertUser(db);
    await setYearGoal(db, user.id, 2026, 12, JUNE);
    const data = await exportAccountData(db, user.id);
    expect(data.goals).toEqual([
      { year: 2026, target: 12, setAt: expect.any(Date), changedAt: expect.any(Date) },
    ]);
    expect((await exportAccountData(db, user.id, JUNE, { social: false })).goals).toEqual([]);
  });
});

describe("games marked finished without a date", () => {
  const mark = async (userId: string, gameId: string, at: string) => {
    await setStatus(db, userId, gameId, "finished");
    await db
      .update(libraryEntries)
      .set({ updatedAt: new Date(at) })
      .where(eq(libraryEntries.gameId, gameId));
  };

  it("are offered when they were marked that year, unless they were imported", async () => {
    const user = await insertUser(db);
    const bare = await insertGame(db, { title: "Marked" });
    await mark(user.id, bare.id, "2026-03-05T10:00:00Z");
    const logged = await insertGame(db, { title: "Logged without a date" });
    await logSave(db, user.id, { gameId: logged.id, rating: 8 });
    await mark(user.id, logged.id, "2026-04-05T10:00:00Z");
    const old = await insertGame(db, { title: "Last year" });
    await mark(user.id, old.id, "2025-04-05T10:00:00Z");
    const imported = await insertGame(db, { title: "Imported" });
    await db.insert(saves).values({ userId: user.id, gameId: imported.id, importedAt: JUNE });
    await mark(user.id, imported.id, "2026-04-06T10:00:00Z");
    const dated = await finish(user.id, "2026-04-04", "Dated");
    await mark(user.id, dated.id, "2026-04-07T10:00:00Z");

    const found = await listUndatedFinishes(db, user.id, 2026);
    expect(found.map((g) => [g.title, g.markedOn])).toEqual([
      ["Logged without a date", "2026-04-05"],
      ["Marked", "2026-03-05"],
    ]);
    expect(await listUndatedFinishes(db, user.id, 2026, 1)).toHaveLength(1);
  });

  it("count once their day is set, on the save they have or a new one", async () => {
    const user = await insertUser(db);
    await setYearGoal(db, user.id, 2026, 3, JUNE);
    const bare = await insertGame(db);
    await mark(user.id, bare.id, "2026-03-05T10:00:00Z");
    const logged = await insertGame(db);
    const save = await logSave(db, user.id, { gameId: logged.id, rating: 8 });

    await setFinishDate(db, user.id, bare.id, "2026-03-05");
    await setFinishDate(db, user.id, logged.id, "2026-04-05");
    expect(await getGoalProgress(db, user.id, 2026)).toMatchObject({ finished: 2 });
    expect(await listUndatedFinishes(db, user.id, 2026)).toEqual([]);
    const mine = await db.select().from(saves).where(eq(saves.userId, user.id));
    expect(mine).toHaveLength(2);
    expect(mine.find((s) => s.id === save.id)).toMatchObject({
      finishedOn: "2026-04-05",
      rating: 8,
    });
  });

  it("refuse a missing day, one before the start, and one to come", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await logSave(db, user.id, { gameId: game.id, status: "playing", startedOn: "2026-02-01" });
    await expect(setFinishDate(db, user.id, game.id, undefined)).rejects.toThrow(/Choose a day/);
    await expect(setFinishDate(db, user.id, game.id, "2026-01-01")).rejects.toThrow(/before/);
    await expect(setFinishDate(db, user.id, game.id, "2999-01-01")).rejects.toThrow(/future/);
    await expect(setFinishDate(db, user.id, game.id, "soon")).rejects.toMatchObject({
      code: "invalid",
    });
  });
});

describe("listFollowedGoals", () => {
  it("has the goals of the people followed, the closest to reached first", async () => {
    const me = await insertUser(db);
    const [near, far, noGoal, stranger, blocked] = await Promise.all(
      Array.from({ length: 5 }, () => insertUser(db)),
    );
    for (const user of [near!, far!, noGoal!, blocked!]) await follow(db, me.id, user.id);
    await setYearGoal(db, me.id, 2026, 5, JUNE);
    await setYearGoal(db, near!.id, 2026, 2, JUNE);
    await finish(near!.id, "2026-02-02");
    await setYearGoal(db, far!.id, 2026, 10, JUNE);
    await finish(far!.id, "2026-02-02");
    await finish(far!.id, "2026-02-03");
    await setYearGoal(db, stranger!.id, 2026, 1, JUNE);
    await setYearGoal(db, blocked!.id, 2026, 1, JUNE);
    await setYearGoal(db, noGoal!.id, 2027, 4, DECEMBER);
    await blockUser(db, me.id, blocked!.id);

    const goals = await listFollowedGoals(db, me.id, 2026);
    expect(goals).toEqual([
      expect.objectContaining({
        year: 2026,
        target: 2,
        finished: 1,
        user: expect.objectContaining({ handle: near!.handle }),
      }),
      expect.objectContaining({
        target: 10,
        finished: 2,
        user: expect.objectContaining({ handle: far!.handle }),
      }),
    ]);
    expect(await listFollowedGoals(db, me.id, 2026, 1)).toHaveLength(1);
  });

  it("keeps no goal of 0 in the database", async () => {
    const user = await insertUser(db);
    await expect(
      db.insert(yearGoals).values({ userId: user.id, year: 2026, target: 0 }),
    ).rejects.toThrow();
  });
});
