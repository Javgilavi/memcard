import { gameStats, libraryEntries, platforms, reviews, saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  getStatus,
  importRows,
  logSave,
  matchImportRows,
  normalizeTitle,
  ownedGameIds,
  recomputeGameStatsFor,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

describe("matchImportRows", () => {
  it("matches exact titles, prefers the right year, and suggests close ones", async () => {
    const remake = await insertGame(db, {
      title: "Resident Evil 4",
      firstReleasedOn: "2023-03-24",
      popularity: 10,
    });
    const original = await insertGame(db, {
      title: "Resident Evil 4",
      firstReleasedOn: "2005-01-11",
      popularity: 5,
    });
    const hollow = await insertGame(db, { title: "Hollow Knight" });

    const [byYear, noYear, close, none, trademark] = await matchImportRows(db, [
      { title: "resident evil 4", year: 2005 },
      { title: "Resident Evil 4", year: null },
      { title: "Hollow Knigth", year: null },
      { title: "Definitely Not A Game Title", year: null },
      { title: "Hollow Knight™", year: null },
    ]);
    expect(byYear).toMatchObject({ game: { id: original.id }, exact: true });
    expect(noYear).toMatchObject({ game: { id: remake.id }, exact: true });
    expect(close).toMatchObject({ game: { id: hollow.id }, exact: false });
    expect(none).toBeNull();
    expect(trademark).toMatchObject({ game: { id: hollow.id }, exact: true });
  });

  it("normalizes titles the way people type them", () => {
    expect(normalizeTitle("  Baldur’s  Gate™ 3 ")).toBe("baldur's gate 3");
  });
});

describe("importRows", () => {
  it("logs played games, files the rest, and leaves what the player has alone", async () => {
    const user = await insertUser(db);
    const [pc] = await db.insert(platforms).values({ slug: "pc", name: "PC" }).returning();
    const hades = await insertGame(db, { title: "Hades" });
    const celeste = await insertGame(db, { title: "Celeste" });
    const tunic = await insertGame(db, { title: "Tunic" });
    const owned = await insertGame(db, { title: "Already logged" });
    const queued = await insertGame(db, { title: "Already queued" });
    await logSave(db, user.id, { gameId: owned.id, rating: 2 });
    await setStatus(db, user.id, queued.id, "wishlist");

    const result = await importRows(db, user.id, [
      {
        gameId: hades.id,
        status: "finished",
        platform: "pc",
        rating: 9,
        finishedOn: "2024-02-03",
        review: "Every run, different.",
      },
      { gameId: hades.id, status: "dropped", rating: 1 }, // a duplicate: the first wins
      { gameId: celeste.id, status: "queued" },
      { gameId: tunic.id, status: "playing", startedOn: "2025-01-05" },
      { gameId: owned.id, status: "finished", rating: 10, review: "Overwrite?" },
      { gameId: queued.id, status: "finished", rating: 10 },
    ]);
    expect(result).toEqual({ saved: 2, listed: 1, alreadyThere: 3 });

    const [hadesSave] = await db.select().from(saves).where(eq(saves.gameId, hades.id));
    expect(hadesSave).toMatchObject({ rating: 9, finishedOn: "2024-02-03", platformId: pc!.id });
    const [review] = await db.select().from(reviews).where(eq(reviews.saveId, hadesSave!.id));
    expect(review?.body).toBe("Every run, different.");
    expect(await getStatus(db, user.id, hades.id)).toBe("finished");
    expect(await getStatus(db, user.id, celeste.id)).toBe("queued");
    expect(await db.select().from(saves).where(eq(saves.gameId, celeste.id))).toEqual([]);
    expect(await getStatus(db, user.id, tunic.id)).toBe("playing");

    // A second preview would know all of these now.
    expect(await ownedGameIds(db, user.id, [hades.id, celeste.id, owned.id])).toEqual(
      new Set([hades.id, celeste.id, owned.id]),
    );

    // Nothing the player chose was touched.
    const ownedSaves = await db.select().from(saves).where(eq(saves.gameId, owned.id));
    expect(ownedSaves.map((s) => s.rating)).toEqual([2]);
    expect(await getStatus(db, user.id, queued.id)).toBe("wishlist");

    // Stats are up to date for what was imported.
    const [stats] = await db.select().from(gameStats).where(eq(gameStats.gameId, hades.id));
    expect(stats).toMatchObject({ saveCount: 1, ratingCount: 1, reviewCount: 1 });
    expect(stats?.histogram[8]).toBe(1);
  });

  it("refuses rows that don't make sense, and ignores unknown games", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await expect(
      importRows(db, user.id, [{ gameId: game.id, status: "finished", rating: 11 }]),
    ).rejects.toMatchObject({ code: "invalid" });
    const result = await importRows(db, user.id, [
      { gameId: "00000000-0000-4000-8000-000000000000", status: "finished" },
    ]);
    expect(result).toEqual({ saved: 0, listed: 0, alreadyThere: 1 });
    expect(await db.select().from(libraryEntries)).toEqual([]);
  });

  it("recomputes stats for many games in one go, like one at a time", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    const a = await insertGame(db);
    const b = await insertGame(db);
    await db.insert(saves).values([
      { userId: user.id, gameId: a.id, rating: 4 },
      { userId: other.id, gameId: a.id, rating: 10 },
      { userId: user.id, gameId: b.id },
    ]);
    await recomputeGameStatsFor(db, [a.id, b.id, a.id]);
    const rows = await db.select().from(gameStats);
    expect(rows.find((r) => r.gameId === a.id)).toMatchObject({
      saveCount: 2,
      ratingCount: 2,
      ratingAvg: 7,
      histogram: [0, 0, 0, 1, 0, 0, 0, 0, 0, 1],
    });
    expect(rows.find((r) => r.gameId === b.id)).toMatchObject({ saveCount: 1, ratingAvg: null });
  });
});
