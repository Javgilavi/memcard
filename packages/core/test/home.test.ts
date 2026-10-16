import { lists, reviews, saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addToList,
  createList,
  listFrontPageReviews,
  listRecentShelves,
  logSave,
  popularThisWeek,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const NOW = new Date("2026-10-16T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

/** A save logged `days` ago (fractional days are fine). */
async function logged(userId: string, gameId: string, days: number, review?: string) {
  const save = await logSave(db, userId, {
    gameId,
    status: "playing",
    review: review ? { body: review, hasSpoilers: false } : undefined,
  });
  await db
    .update(saves)
    .set({ createdAt: daysAgo(days) })
    .where(eq(saves.id, save.id));
  return save;
}

const titles = (games: { title: string }[]) => games.map((g) => g.title);

describe("popularThisWeek", () => {
  it("ranks by how many people logged a game in the last seven days, inside the window only", async () => {
    const [ana, ben, cai] = [await insertUser(db), await insertUser(db), await insertUser(db)];
    const hades = await insertGame(db, { title: "Hades" });
    const celeste = await insertGame(db, { title: "Celeste" });
    const deadCells = await insertGame(db, { title: "Dead Cells" });
    const old = await insertGame(db, { title: "Old news" });
    const future = await insertGame(db, { title: "Clock skew" });
    for (const u of [ana, ben]) await logged(u.id, celeste.id, 1);
    // Two of Hades' three players logged it just inside the window.
    await logged(cai.id, hades.id, 2);
    for (const u of [ana, ben]) await logged(u.id, hades.id, 6.99);
    // One person logging replays counts once.
    for (let i = 0; i < 5; i++) await logged(cai.id, deadCells.id, 1);
    // Just outside the window, and after "now".
    for (const u of [ana, ben, cai]) await logged(u.id, old.id, 7.01);
    await logged(ana.id, future.id, -0.01);

    // Three games this week, then the all-time top-up (Old news has the most saves ever).
    const { games } = await popularThisWeek(db, { now: NOW, limit: 4 });
    expect(titles(games)).toEqual(["Hades", "Celeste", "Dead Cells", "Old news"]);
  });

  it("tops up a quiet week with all-time popularity, without repeating games", async () => {
    const ana = await insertUser(db);
    const hades = await insertGame(db, { title: "Hades" });
    const classic = await insertGame(db, { title: "Classic", popularity: 900 });
    await insertGame(db, { title: "Obscure", popularity: 1 });
    await logged(ana.id, hades.id, 1);
    await logged(ana.id, classic.id, 30);

    const result = await popularThisWeek(db, { now: NOW, limit: 3 });
    expect(titles(result.games)).toEqual(["Hades", "Classic", "Obscure"]);
    expect(result.thisWeek).toBe(false);
  });

  it("calls a week with enough games 'this week'", async () => {
    const ana = await insertUser(db);
    for (let i = 0; i < 4; i++) {
      const game = await insertGame(db, { title: `Week ${i}` });
      await logged(ana.id, game.id, 1);
    }
    await insertGame(db, { title: "Filler" });
    const result = await popularThisWeek(db, { now: NOW, limit: 10 });
    expect(result.thisWeek).toBe(true);
    expect(result.games).toHaveLength(5);
  });

  it("shows only games Browse shows and ignores imported saves", async () => {
    const ana = await insertUser(db);
    const bare = await insertGame(db, { title: "No cover", coverUrl: null });
    const dlc = await insertGame(db, { title: "Expansion", kind: "dlc" });
    const imported = await insertGame(db, { title: "Imported", popularity: 0 });
    const real = await insertGame(db, { title: "Real" });
    for (const g of [bare, dlc, imported, real]) await logged(ana.id, g.id, 1);
    await db
      .update(saves)
      .set({ importedAt: daysAgo(1) })
      .where(eq(saves.gameId, imported.id));
    // Imported doesn't count this week; it only turns up in the all-time top-up.

    const { games } = await popularThisWeek(db, { now: NOW, limit: 5 });
    expect(titles(games)).toEqual(["Real", "Imported"]);
  });
});

describe("listFrontPageReviews", () => {
  it("lists the newest written reviews, flags spoilers and skips imported, blank and unlisted ones", async () => {
    const ana = await insertUser(db);
    const game = await insertGame(db, { title: "Outer Wilds" });
    const dlc = await insertGame(db, { title: "Echoes of the Eye", kind: "dlc" });
    await logged(ana.id, game.id, 3, "Older review");
    const spoiler = await logged(ana.id, game.id, 1, "The sun explodes");
    await db.update(reviews).set({ hasSpoilers: true }).where(eq(reviews.saveId, spoiler.id));
    const imported = await logged(ana.id, game.id, 0.5, "From another site");
    await db.update(saves).set({ importedAt: NOW }).where(eq(saves.id, imported.id));
    const blank = await logged(ana.id, game.id, 0.2, "x");
    await db.update(reviews).set({ body: "   " }).where(eq(reviews.saveId, blank.id));
    await logged(ana.id, dlc.id, 0.1, "Expansion review");

    const rows = await listFrontPageReviews(db, 10);
    expect(rows.map((r) => [r.body, r.hasSpoilers])).toEqual([
      ["The sun explodes", true],
      ["Older review", false],
    ]);
    expect(rows[0]?.author.handle).toBe(ana.handle);
    expect(rows[0]?.game.slug).toBe(game.slug);
  });
});

describe("listRecentShelves", () => {
  it("shows non-empty shelves, newest first, one per player, with their first covers", async () => {
    const [ana, ben] = [await insertUser(db), await insertUser(db)];
    const games = [];
    for (let i = 0; i < 5; i++) games.push(await insertGame(db, { title: `G${i}` }));
    await createList(db, ana.id, { title: "Empty shelf" });
    const anaOld = await createList(db, ana.id, { title: "Ana's older" });
    await addToList(db, ana.id, anaOld.id, games[0]!.id);
    const anaNew = await createList(db, ana.id, { title: "Ana's newer" });
    for (const g of games) await addToList(db, ana.id, anaNew.id, g.id);
    const benList = await createList(db, ben.id, { title: "Ben's" });
    await addToList(db, ben.id, benList.id, games[1]!.id);

    const at = (list: { id: string }, days: number) =>
      db
        .update(lists)
        .set({ updatedAt: daysAgo(days) })
        .where(eq(lists.id, list.id));
    await at(anaOld, 3);
    await at(anaNew, 2);
    await at(benList, 1);

    const shelves = await listRecentShelves(db, 10);
    expect(shelves.map((s) => s.title)).toEqual(["Ben's", "Ana's newer"]);
    const newer = shelves[1]!;
    expect(newer.count).toBe(5);
    expect(titles(newer.games)).toEqual(["G0", "G1", "G2", "G3"]);
    expect(newer.owner.handle).toBe(ana.handle);
  });
});
