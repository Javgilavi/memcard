import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  getStatus,
  listCalendarMonths,
  listComingUp,
  listMonthReleases,
  listMostAwaited,
  listStatusesAmong,
  listStatusesSince,
  monthAfter,
  parseMonth,
  setStatus,
  wishFor,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const TODAY = "2026-12-25";
const game = (title: string, firstReleasedOn: string | null, popularity = 0) =>
  insertGame(db, { title, firstReleasedOn, popularity });
const titles = (games: { title: string }[]) => games.map(({ title }) => title);

describe("months", () => {
  it("go on into the next year, and back", () => {
    expect(monthAfter("2026-12", 1)).toBe("2027-01");
    expect(monthAfter("2027-01", -1)).toBe("2026-12");
    expect(monthAfter("2026-12", 0)).toBe("2026-12");
  });

  it("are read from an address, if a game could be in them", () => {
    for (const month of ["1971-01", "1998-11", "2027-01", "2031-12"])
      expect(parseMonth(month, TODAY)).toBe(month);
    for (const other of ["1970-12", "2032-01", "2027-13", "2027-1", "2027-00", "january", ""])
      expect(parseMonth(other, TODAY)).toBeNull();
  });
});

describe("the calendar", () => {
  beforeEach(async () => {
    await game("Last month", "2026-11-30");
    await game("Out on the first", "2026-12-01");
    await game("Out today", TODAY, 1);
    await game("Well known, out today", TODAY, 9);
    await game("Next week", "2027-01-04", 3);
    await game("End of January", "2027-01-30", 7);
    await game("February", "2027-02-01", 5);
    await game("Some day in 2026", "2026-12-31", 99);
    await game("Some day in 2027", "2027-12-31", 50);
    await game("2027, says Wikidata", "2027-01-01", 40);
    await game("Who knows when", null, 99);
    await insertGame(db, { title: "Artless", firstReleasedOn: "2027-01-04", coverUrl: null });
    await insertGame(db, { title: "Its extra", firstReleasedOn: "2027-01-04", kind: "dlc" });
  });

  it("has what comes out from today on, soonest first", async () => {
    expect(titles(await listComingUp(db, TODAY))).toEqual([
      "Well known, out today",
      "Out today",
      "Next week",
      "End of January",
      "February",
    ]);
    expect(titles(await listComingUp(db, TODAY, 1))).toEqual(["Well known, out today"]);
  });

  it("has the best known of a month, and how many there are", async () => {
    const january = await listMonthReleases(db, "2027-01");
    expect(titles(january.games)).toEqual(["End of January", "Next week"]);
    expect(january.total).toBe(2);
    expect(january.games[0]).not.toHaveProperty("total");
    const one = await listMonthReleases(db, "2027-01", 1);
    expect(titles(one.games)).toEqual(["End of January"]);
    expect(one.total).toBe(2);
    expect(await listMonthReleases(db, "1998-11")).toEqual({ games: [], total: 0 });
  });

  it("lists the months with something in them, from the last one on", async () => {
    await game("Long gone", "2026-10-31");
    expect(await listCalendarMonths(db, TODAY)).toEqual([
      { month: "2026-11", games: 1 },
      { month: "2026-12", games: 3 },
      { month: "2027-01", games: 2 },
      { month: "2027-02", games: 1 },
    ]);
  });

  it("knows the most awaited, with a day or without, but not a year that's ending", async () => {
    expect(titles(await listMostAwaited(db, TODAY))).toEqual([
      "Some day in 2027",
      "2027, says Wikidata",
      "End of January",
      "February",
      "Next week",
    ]);
    expect(titles(await listMostAwaited(db, "2026-10-20", 2))).toEqual([
      "Some day in 2026",
      "Some day in 2027",
    ]);
  });
});

describe("wishing for a game", () => {
  it("puts it on the wishlist and takes it off, and leaves any other status alone", async () => {
    const ana = await insertUser(db, { handle: "ana" });
    const { id } = await game("Next week", "2027-01-04");
    expect(await wishFor(db, ana.id, id, true)).toBe("wishlist");
    expect(await wishFor(db, ana.id, id, true)).toBe("wishlist");
    expect(await wishFor(db, ana.id, id, false)).toBeNull();
    expect(await wishFor(db, ana.id, id, false)).toBeNull();
    expect(await getStatus(db, ana.id, id)).toBeNull();

    await setStatus(db, ana.id, id, "queued");
    expect(await wishFor(db, ana.id, id, true)).toBe("queued");
    expect(await wishFor(db, ana.id, id, false)).toBe("queued");
    await expect(
      wishFor(db, ana.id, "00000000-0000-4000-8000-000000000000", true),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("shows on the lists of games to come, for that player only", async () => {
    const ana = await insertUser(db, { handle: "ana" });
    const luis = await insertUser(db, { handle: "luis" });
    const next = await game("Next week", "2027-01-04");
    const today = await game("Out today", TODAY);
    const old = await game("Old", "2017-02-24");
    const never = await game("Who knows when", null);
    for (const { id } of [next, old, never]) await wishFor(db, ana.id, id, true);
    await setStatus(db, ana.id, today.id, "playing");
    await wishFor(db, luis.id, today.id, true);
    expect(await listStatusesSince(db, ana.id, TODAY)).toEqual({
      [next.id]: "wishlist",
      [today.id]: "playing",
    });
    expect(await listStatusesSince(db, luis.id, "2026-12-26")).toEqual({});
    expect(await listStatusesAmong(db, ana.id, [old.id, today.id])).toEqual({
      [old.id]: "wishlist",
      [today.id]: "playing",
    });
    expect(await listStatusesAmong(db, luis.id, [old.id])).toEqual({});
    expect(await listStatusesAmong(db, ana.id, [])).toEqual({});
  });
});
