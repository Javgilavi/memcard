import { genres, platforms, saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addSession,
  getYearInReview,
  getYearSummary,
  isWrappedYear,
  listWrappedYears,
  logSave,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

async function genre(slug: string) {
  const [row] = await db.insert(genres).values({ slug, name: slug.toUpperCase() }).returning();
  return row!;
}

describe("getYearInReview", () => {
  it("sums up one year and leaves the others out", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    const rpg = await genre("rpg");
    const puzzle = await genre("puzzle");
    const [pc] = await db.insert(platforms).values({ slug: "pc", name: "PC" }).returning();
    const elden = await insertGame(db, { title: "Elden Ring", primaryGenreId: rpg.id });
    const tunic = await insertGame(db, { title: "Tunic", primaryGenreId: rpg.id });
    const baba = await insertGame(db, { title: "Baba Is You", primaryGenreId: puzzle.id });
    const old = await insertGame(db, { title: "Old Game" });

    const eldenSave = await logSave(db, user.id, {
      gameId: elden.id,
      finishedOn: "2025-03-10",
      rating: 9,
      platformId: pc!.id,
      review: { body: "Huge.", hasSpoilers: false },
    });
    await logSave(db, user.id, {
      gameId: tunic.id,
      finishedOn: "2025-03-20",
      rating: 10,
      platformId: pc!.id,
    });
    const babaSave = await logSave(db, user.id, {
      gameId: baba.id,
      status: "playing",
      startedOn: "2025-01-05",
    });
    await logSave(db, user.id, { gameId: old.id, finishedOn: "2024-12-31", rating: 10 });
    await logSave(db, other.id, { gameId: elden.id, finishedOn: "2025-05-01", rating: 2 });

    await addSession(db, user.id, eldenSave.id, { playedOn: "2025-03-01", minutes: 300 });
    await addSession(db, user.id, eldenSave.id, { playedOn: "2025-03-02", minutes: 240 });
    await addSession(db, user.id, babaSave.id, { playedOn: "2025-01-05", minutes: 60 });
    // A session from another year doesn't count.
    await addSession(db, user.id, eldenSave.id, { playedOn: "2024-12-30", minutes: 999 });

    const year = await getYearInReview(db, user.id, 2025);
    expect(year).toMatchObject({
      year: 2025,
      saves: 3,
      games: 3,
      finished: 2,
      reviews: 1,
      rated: 2,
      minutes: 600,
      topGenre: { slug: "rpg", count: 2 },
      topPlatform: { name: "PC", count: 2 },
    });
    expect(year.ratingAvg).toBeCloseTo(9.5);
    expect(year.byMonth).toEqual([1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(year.favourite?.title).toBe("Tunic");
    expect(year.mostPlayed).toMatchObject({ title: "Elden Ring", minutes: 540 });
    expect(year.firstGame?.title).toBe("Baba Is You");
    expect(year.covers.map((g) => g.title)).toEqual(["Tunic", "Elden Ring", "Baba Is You"]);
    expect(await listWrappedYears(db, user.id)).toEqual([2025, 2024]);
    expect(await listWrappedYears(db, other.id)).toEqual([2025]);
  });

  it("counts imported, undated saves only in years they were played", async () => {
    const user = await insertUser(db);
    const rpg = await genre("rpg");
    const played = await insertGame(db, { title: "Played", primaryGenreId: rpg.id });
    const shelf = await insertGame(db, { title: "Never played", primaryGenreId: rpg.id });
    // What a Steam import writes: saves with no dates, logged when the account was connected.
    const [playedSave] = await db
      .insert(saves)
      .values({ userId: user.id, gameId: played.id, createdAt: new Date("2025-02-01") })
      .returning();
    await db
      .insert(saves)
      .values({ userId: user.id, gameId: shelf.id, createdAt: new Date("2025-02-01") });
    await addSession(db, user.id, playedSave!.id, { playedOn: "2025-06-10", minutes: 90 });

    const year = await getYearInReview(db, user.id, 2025);
    expect(year).toMatchObject({ saves: 1, games: 1, minutes: 90 });
    expect(year.byMonth[5]).toBe(1); // June, when it was played, not February
    expect(year.covers.map((g) => g.title)).toEqual(["Played"]);
    expect(await listWrappedYears(db, user.id)).toEqual([2025]);
  });

  it("counts a replayed game once for the main genre", async () => {
    const user = await insertUser(db);
    const rpg = await genre("rpg");
    const puzzle = await genre("puzzle");
    const loved = await insertGame(db, { title: "Loved", primaryGenreId: puzzle.id });
    const a = await insertGame(db, { title: "A", primaryGenreId: rpg.id });
    const b = await insertGame(db, { title: "B", primaryGenreId: rpg.id });
    for (const date of ["2025-01-10", "2025-05-10", "2025-09-10"]) {
      await logSave(db, user.id, { gameId: loved.id, finishedOn: date, isReplay: true });
    }
    await logSave(db, user.id, { gameId: a.id, finishedOn: "2025-02-01" });
    await logSave(db, user.id, { gameId: b.id, finishedOn: "2025-03-01" });
    const year = await getYearInReview(db, user.id, 2025);
    expect(year.topGenre).toMatchObject({ slug: "rpg", count: 2 });
    // Five saves, three games, all three finished: a replay is still one game.
    expect(year).toMatchObject({ saves: 5, games: 3, finished: 3 });
    expect(year.covers).toHaveLength(3);
  });

  it("counts a game played this year even if it was finished before", async () => {
    const user = await insertUser(db);
    const old = await insertGame(db, { title: "Old favourite" });
    const save = await logSave(db, user.id, {
      gameId: old.id,
      finishedOn: "2024-11-01",
      rating: 10,
    });
    await addSession(db, user.id, save.id, { playedOn: "2025-03-15", minutes: 300 });
    await addSession(db, user.id, save.id, { playedOn: "2025-07-02", minutes: 300 });

    const year = await getYearInReview(db, user.id, 2025);
    // Played in 2025, so it's one of 2025's games and its most-played, but not finished in 2025.
    expect(year).toMatchObject({ games: 1, finished: 0, minutes: 600 });
    expect(year.mostPlayed?.title).toBe("Old favourite");
    // Its 10 is a 2024 rating: not 2025's best, not in 2025's average.
    expect(year).toMatchObject({ favourite: null, rated: 0, ratingAvg: null });
    // Active in March and in July, not piled into its first month.
    expect(year.byMonth).toEqual([0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
    expect(await listWrappedYears(db, user.id, new Date("2026-10-14"))).toEqual([2025, 2024]);
  });

  it("puts a game played over New Year in both years", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db, { title: "Over New Year" });
    await logSave(db, user.id, {
      gameId: game.id,
      startedOn: "2024-12-20",
      finishedOn: "2025-01-05",
      rating: 8,
    });

    const before = await getYearInReview(db, user.id, 2024);
    expect(before).toMatchObject({ games: 1, finished: 0 });
    expect(before.byMonth[11]).toBe(1); // December, when it was started
    expect(before.firstGame?.title).toBe("Over New Year");
    const after = await getYearInReview(db, user.id, 2025);
    expect(after).toMatchObject({ games: 1, finished: 1 });
    expect(after.byMonth[0]).toBe(1); // January, when it was finished
    expect(await listWrappedYears(db, user.id, new Date("2026-10-14"))).toEqual([2025, 2024]);
  });

  it("names no main genre without a clear winner", async () => {
    const user = await insertUser(db);
    const rpg = await genre("rpg");
    const puzzle = await genre("puzzle");
    const a = await insertGame(db, { primaryGenreId: rpg.id });
    const b = await insertGame(db, { primaryGenreId: puzzle.id });
    await logSave(db, user.id, { gameId: a.id, finishedOn: "2025-01-01" });
    await logSave(db, user.id, { gameId: b.id, finishedOn: "2025-02-01" });
    expect((await getYearInReview(db, user.id, 2025)).topGenre).toBeNull();
  });

  it("never offers a year outside 2000 to now", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await logSave(db, user.id, { gameId: game.id, finishedOn: "1998-05-01" });
    await logSave(db, user.id, { gameId: game.id, finishedOn: "2024-05-01" });
    expect(await listWrappedYears(db, user.id, new Date("2026-10-14"))).toEqual([2024]);
  });

  it("gives the share card just the numbers and covers", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db, { title: "Solo" });
    await logSave(db, user.id, { gameId: game.id, finishedOn: "2025-04-01", rating: 7 });
    expect(await getYearSummary(db, user.id, 2025)).toMatchObject({
      saves: 1,
      games: 1,
      finished: 1,
      covers: [{ title: "Solo" }],
    });
  });

  it("is empty for a year with nothing in it", async () => {
    const user = await insertUser(db);
    const year = await getYearInReview(db, user.id, 2025);
    expect(year).toMatchObject({
      saves: 0,
      minutes: 0,
      favourite: null,
      mostPlayed: null,
      firstGame: null,
      topGenre: null,
      covers: [],
    });
    expect(year.byMonth).toHaveLength(12);
  });

  it("only offers sensible years", () => {
    const today = new Date("2026-10-14");
    expect(isWrappedYear(2026, today)).toBe(true);
    expect(isWrappedYear(2027, today)).toBe(false);
    expect(isWrappedYear(1999, today)).toBe(false);
    expect(isWrappedYear(2025.5, today)).toBe(false);
  });
});
