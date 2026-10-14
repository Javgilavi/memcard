import { genres, platforms } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addSession,
  getYearInReview,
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
