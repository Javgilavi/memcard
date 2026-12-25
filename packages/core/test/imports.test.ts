import { gameStats, libraryEntries, platforms, reviews, saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { rowsToImport } from "../src/import-choices.ts";
import {
  follow,
  getImportChoice,
  getStatus,
  getUserStats,
  getYearInReview,
  importRows,
  listDiary,
  listFeed,
  listFrontPageReviews,
  listWrappedYears,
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

  it("matches the catalogue's curly quotes and trademarks exactly, both ways", async () => {
    const baldur = await insertGame(db, { title: "Baldur’s Gate™ 3" });
    const [match] = await matchImportRows(db, [{ title: "Baldur's Gate 3", year: null }]);
    expect(match).toMatchObject({ game: { id: baldur.id }, exact: true });
  });

  it("marks titles past the close-match limit as not searched", async () => {
    const rows = Array.from({ length: 205 }, (_, i) => ({
      title: `Nothing like this ${i}`,
      year: null,
    }));
    const results = await matchImportRows(db, rows);
    expect(results.filter((r) => r === "not-searched")).toHaveLength(5);
    expect(results.filter((r) => r === null)).toHaveLength(200);
  });

  it("normalizes titles the way people type them", () => {
    expect(normalizeTitle("  Baldur’s  Gate™ 3 ")).toBe("baldur's gate 3");
  });
});

describe("importRows", () => {
  it("logs played games, files the rest, and leaves what the player has alone", async () => {
    const user = await insertUser(db);
    const [pc] = await db.insert(platforms).values({ slug: "pc", name: "PC" }).returning();
    const [ps5] = await db
      .insert(platforms)
      .values({ slug: "playstation-5", name: "PlayStation 5", abbreviation: "PS5" })
      .returning();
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
      { gameId: tunic.id, status: "playing", startedOn: "2025-01-05", platform: "PS5" },
      { gameId: owned.id, status: "finished", rating: 10, review: "Overwrite?" },
      { gameId: queued.id, status: "finished", rating: 10 },
    ]);
    expect(result).toEqual({
      saved: 2,
      listed: 1,
      alreadyThere: 3,
      byHand: 0,
      unknown: 0,
      reviewsHeld: 0,
    });

    const [hadesSave] = await db.select().from(saves).where(eq(saves.gameId, hades.id));
    expect(hadesSave).toMatchObject({ rating: 9, finishedOn: "2024-02-03", platformId: pc!.id });
    const [review] = await db.select().from(reviews).where(eq(reviews.saveId, hadesSave!.id));
    expect(review?.body).toBe("Every run, different.");
    expect(await getStatus(db, user.id, hades.id)).toBe("finished");
    expect(await getStatus(db, user.id, celeste.id)).toBe("queued");
    expect(await db.select().from(saves).where(eq(saves.gameId, celeste.id))).toEqual([]);
    expect(await getStatus(db, user.id, tunic.id)).toBe("playing");
    const [tunicSave] = await db.select().from(saves).where(eq(saves.gameId, tunic.id));
    expect(tunicSave?.platformId).toBe(ps5!.id);
    expect(tunicSave?.importedAt).toBeInstanceOf(Date);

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

  it("keeps imported games out of feeds, recent reviews and this year's Wrapped", async () => {
    const player = await insertUser(db);
    const friend = await insertUser(db);
    await follow(db, friend.id, player.id);
    const old = await insertGame(db, { title: "Played long ago" });
    const dated = await insertGame(db, { title: "Finished in 2019" });
    await importRows(db, player.id, [
      { gameId: old.id, status: "finished", rating: 8, review: "Loved it back then." },
      { gameId: dated.id, status: "finished", finishedOn: "2019-05-01" },
    ]);
    expect(await listFeed(db, friend.id)).toEqual([]);
    expect(await listFrontPageReviews(db)).toEqual([]);
    const thisYear = new Date().getUTCFullYear();
    expect((await getYearInReview(db, player.id, thisYear)).games).toBe(0);
    // A dated import still belongs to its own year.
    expect(await listWrappedYears(db, player.id)).toEqual([2019]);
  });

  it("gives undated imports no year in stats, and pages through them in the diary", async () => {
    const user = await insertUser(db);
    const ids = await Promise.all(
      Array.from({ length: 60 }, (_, i) => insertGame(db, { title: `Imported ${i}` })),
    );
    await importRows(
      db,
      user.id,
      ids.map((g) => ({ gameId: g.id, status: "finished" as const, rating: 6 })),
    );
    expect((await getUserStats(db, user.id)).byYear).toEqual([]);

    // Nor a day in the diary, after everything that has one. It still reaches all sixty.
    const dated = await insertGame(db);
    await logSave(db, user.id, { gameId: dated.id, finishedOn: "2019-05-04" });
    const [latest] = await listDiary(db, user.id, { limit: 1 });
    expect(latest).toMatchObject({ day: "2019-05-04", game: { id: dated.id } });
    const first = await listDiary(db, user.id, { after: latest?.id, limit: 50 });
    expect(first.every((e) => e.day === null)).toBe(true);
    expect(await listDiary(db, user.id, { before: "2019-05-04" })).toHaveLength(60);
    const rest = await listDiary(db, user.id, { after: first[first.length - 1]?.id, limit: 50 });
    expect(first).toHaveLength(50);
    expect(rest).toHaveLength(10);
    expect(new Set([...first, ...rest].map((e) => e.id)).size).toBe(60);
  });

  it("leaves search's similarity setting as it found it", async () => {
    await db.transaction(async (tx) => {
      await matchImportRows(tx, [{ title: "Something close to nothing", year: null }]);
      const [row] = await tx.execute<{ v: string }>(
        sql`select current_setting('pg_trgm.similarity_threshold') as v`,
      );
      expect(Number(row?.v)).toBeCloseTo(0.3);
    });
  });

  it("imports once even when two imports of the same file run at once", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    const row = { gameId: game.id, status: "finished" as const, rating: 7 };
    await Promise.all([importRows(db, user.id, [row]), importRows(db, user.id, [row])]);
    expect(await db.select().from(saves).where(eq(saves.userId, user.id))).toHaveLength(1);
  });

  it("refuses dates in the future, as logging by hand does", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await expect(
      importRows(db, user.id, [{ gameId: game.id, status: "finished", finishedOn: "2999-01-01" }]),
    ).rejects.toMatchObject({ code: "invalid" });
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
    expect(result).toEqual({
      saved: 0,
      listed: 0,
      alreadyThere: 0,
      byHand: 0,
      unknown: 1,
      reviewsHeld: 0,
    });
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

describe("games picked by hand", () => {
  it("checks a picked id against the catalogue and says whether the player has it", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db, { title: "Outer Wilds", firstReleasedOn: "2019-05-28" });
    expect(await getImportChoice(db, user.id, game.id)).toMatchObject({
      game: { id: game.id, title: "Outer Wilds" },
      owned: false,
    });
    await setStatus(db, user.id, game.id, "queued");
    expect(await getImportChoice(db, user.id, game.id)).toMatchObject({ owned: true });
    await expect(getImportChoice(db, user.id, "not-an-id")).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(
      getImportChoice(db, user.id, "00000000-0000-4000-8000-000000000000"),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("imports rows resolved by hand and skips skipped ones, never over the player's own", async () => {
    const user = await insertUser(db);
    const matched = await insertGame(db, { title: "Hades" });
    const picked = await insertGame(db, { title: "Disco Elysium" });
    const mine = await insertGame(db, { title: "Celeste" });
    const skipped = await insertGame(db, { title: "Tunic" });
    await logSave(db, user.id, { gameId: mine.id, rating: 9, finishedOn: "2023-01-01" });
    const base = {
      status: "finished" as const,
      platform: null,
      rating: 6,
      startedOn: null,
      finishedOn: null,
      review: null,
    };
    const rows = [
      { ...base, line: 2, match: { id: matched.id, exact: true, owned: false } },
      { ...base, line: 3, match: null },
      { ...base, line: 4, match: null },
      { ...base, line: 5, match: { id: skipped.id, exact: false, owned: false } },
      { ...base, line: 6, match: null },
    ];
    const decisions = new Map([
      [3, { game: { id: picked.id, owned: false }, skip: false }],
      // Picked by hand, but the player already has it: their save stays as it is.
      [4, { game: { id: mine.id, owned: false }, skip: false }],
      [5, { skip: true }],
    ]);
    const result = await importRows(db, user.id, rowsToImport(rows, decisions));
    expect(result).toEqual({
      saved: 2,
      listed: 0,
      alreadyThere: 1,
      byHand: 1,
      unknown: 0,
      reviewsHeld: 0,
    });

    const ratings = await db
      .select({ gameId: saves.gameId, rating: saves.rating })
      .from(saves)
      .where(eq(saves.userId, user.id));
    expect(Object.fromEntries(ratings.map((r) => [r.gameId, r.rating]))).toEqual({
      [matched.id]: 6,
      [picked.id]: 6,
      [mine.id]: 9,
    });
  });

  it("counts a picked game that left the catalogue as unknown, not imported", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    const result = await importRows(db, user.id, [
      { gameId: game.id, status: "queued", byHand: true },
      { gameId: "00000000-0000-4000-8000-000000000000", status: "queued", byHand: true },
    ]);
    expect(result).toEqual({
      saved: 0,
      listed: 1,
      alreadyThere: 0,
      byHand: 1,
      unknown: 1,
      reviewsHeld: 0,
    });
  });
});
