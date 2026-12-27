import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addSession,
  getMonthInReview,
  getMonthSummary,
  isPlayMonth,
  listInbox,
  listPlayedMonths,
  logSave,
  markInboxRead,
  monthBefore,
  monthToLookBackOn,
  summarizeUnread,
  tellMonthEnded,
  worthLookingBack,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

/** A play of a new game. */
async function play(
  userId: string,
  title: string,
  save: { startedOn?: string; finishedOn?: string; rating?: number } = {},
  sessions: [day: string, minutes?: number][] = [],
) {
  const game = await insertGame(db, { title });
  const { id } = await logSave(db, userId, { gameId: game.id, ...save });
  for (const [playedOn, minutes] of sessions)
    await addSession(db, userId, id, { playedOn, minutes });
  return game;
}

describe("a month in games", () => {
  it("has one game for each day: the finished one, else the one played longest", async () => {
    const [ana, luis] = [await insertUser(db), await insertUser(db)];
    await play(ana.id, "Hades", { finishedOn: "2026-11-03", rating: 9 }, [
      ["2026-11-01", 60],
      ["2026-11-03", 10],
    ]);
    await play(ana.id, "Tetris", { rating: 6 }, [
      ["2026-10-31", 500],
      ["2026-11-01", 90],
      ["2026-11-03", 120],
      ["2026-11-30"],
      ["2026-12-01", 500],
    ]);
    await play(ana.id, "Celeste", { startedOn: "2026-11-12" });
    await play(luis.id, "Doom", { finishedOn: "2026-11-05" });

    const november = await getMonthInReview(db, ana.id, "2026-11");
    expect(november.days.map(({ game, ...day }) => ({ ...day, game: game.title }))).toEqual([
      { day: "2026-11-01", game: "Tetris", finished: false, minutes: 150, others: 1 },
      { day: "2026-11-03", game: "Hades", finished: true, minutes: 130, others: 1 },
      { day: "2026-11-12", game: "Celeste", finished: false, minutes: 0, others: 0 },
      { day: "2026-11-30", game: "Tetris", finished: false, minutes: 0, others: 0 },
    ]);
    expect(november).toMatchObject({
      month: "2026-11",
      games: 3,
      finished: 1,
      minutes: 280,
      favourite: { title: "Hades", rating: 9 },
      mostPlayed: { title: "Tetris", minutes: 210 },
      before: { games: 1, minutes: 500 },
    });
    // Tetris was rated who knows when: it's among the rest.
    expect(november.tiers.map((tier) => [tier.rating, tier.games[0]?.title])).toEqual([
      [9, "Hades"],
    ]);
    expect(november.unrated.games.map((game) => game.title).sort()).toEqual(["Celeste", "Tetris"]);
  });

  it("is empty when nothing was played, and has nothing before the first", async () => {
    const ana = await insertUser(db);
    await play(ana.id, "Hades", { finishedOn: "2026-11-03" });
    expect(await getMonthSummary(db, ana.id, "2026-12")).toMatchObject({ games: 0, days: [] });
    expect((await getMonthInReview(db, ana.id, "2026-11")).before).toBeNull();
  });

  it("lists the months with something in them, and only months there have been", async () => {
    const ana = await insertUser(db);
    await play(ana.id, "Hades", { startedOn: "2025-12-30", finishedOn: "2026-02-01" }, [
      ["2026-01-02", 30],
    ]);
    await play(ana.id, "Typo", { startedOn: "0206-01-01" });
    const today = new Date("2026-02-10T12:00:00Z");
    expect(await listPlayedMonths(db, ana.id, today)).toEqual(["2026-02", "2026-01", "2025-12"]);
    // Seen from January, February hasn't come.
    expect(await listPlayedMonths(db, ana.id, new Date("2026-01-10T12:00:00Z"))).toEqual([
      "2026-01",
      "2025-12",
    ]);
  });

  it("knows what a month is", () => {
    const today = new Date("2026-12-27T00:00:00Z");
    expect(["2026-12", "2000-01"].every((month) => isPlayMonth(month, today))).toBe(true);
    expect(
      ["2027-01", "2026-13", "2026-00", "1999-12", "2026", "2026-1", ""].some((month) =>
        isPlayMonth(month, today),
      ),
    ).toBe(false);
    expect([monthBefore("2027-01"), monthBefore("2026-03")]).toEqual(["2026-12", "2026-02"]);
  });
});

describe("a month that ends", () => {
  const inbox = (userId: string) => listInbox(db, userId, { community: false });

  it("is there to look back on for a week, except in January, which has the year", () => {
    expect(monthToLookBackOn("2026-02-01")).toBe("2026-01");
    expect(monthToLookBackOn("2026-02-07")).toBe("2026-01");
    expect(monthToLookBackOn("2026-02-08")).toBeNull();
    expect(monthToLookBackOn("2027-01-01")).toBeNull();
  });

  it("tells whoever played enough in it, once, when it's over everywhere", async () => {
    const [two, daily, one] = [await insertUser(db), await insertUser(db), await insertUser(db)];
    await play(two.id, "Hades", { finishedOn: "2026-10-03" });
    await play(two.id, "Celeste", { finishedOn: "2026-10-31" });
    await play(
      daily.id,
      "Tetris",
      {},
      [1, 2, 3, 4, 5].map((day) => [`2026-10-0${day}`, 30]),
    );
    await play(one.id, "Doom", { finishedOn: "2026-10-05" });

    expect(await tellMonthEnded(db, new Date("2026-10-31T23:17:00Z"))).toBe(0);
    expect(await tellMonthEnded(db, new Date("2026-11-01T09:17:00Z"))).toBe(0);
    expect(await tellMonthEnded(db, new Date("2026-11-01T10:17:00Z"))).toBe(2);
    expect(await tellMonthEnded(db, new Date("2026-11-01T11:17:00Z"))).toBe(0);
    for (const { id, handle } of [two, daily])
      expect(await inbox(id)).toEqual([
        expect.objectContaining({ kind: "month", month: "2026-10", owner: handle, read: false }),
      ]);
    expect(await inbox(one.id)).toEqual([]);
    const since = new Date("2026-10-30T00:00:00Z");
    expect(await summarizeUnread(db, two.id, { since, community: false })).toMatchObject({
      months: 1,
      years: 0,
    });
    expect(
      await Promise.all(
        [two, daily, one].map(async ({ id }) =>
          worthLookingBack(await getMonthSummary(db, id, "2026-10")),
        ),
      ),
    ).toEqual([true, true, false]);
  });

  it("leaves one of these in the inbox, the last", async () => {
    const ana = await insertUser(db);
    for (const day of ["2026-10-03", "2026-10-04"]) await play(ana.id, day, { finishedOn: day });
    await tellMonthEnded(db, new Date("2026-11-01T10:17:00Z"));
    const [first] = await inbox(ana.id);
    await markInboxRead(db, ana.id, { own: [first!.id] });
    // Nothing in November: what they read stays as it was.
    expect(await tellMonthEnded(db, new Date("2026-12-01T10:17:00Z"))).toBe(0);
    expect(await inbox(ana.id)).toMatchObject([{ month: "2026-10", read: true }]);
    for (const day of ["2026-11-03", "2026-11-04"]) await play(ana.id, day, { finishedOn: day });
    expect(await tellMonthEnded(db, new Date("2026-12-02T10:17:00Z"))).toBe(1);
    expect(await inbox(ana.id)).toMatchObject([{ month: "2026-11", read: false }]);
  });
});
