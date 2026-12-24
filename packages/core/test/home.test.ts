import { lists, reviews, saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addToList,
  applyPlaytime,
  blockUser,
  createList,
  follow,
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
  if (review) {
    await db
      .update(reviews)
      .set({ createdAt: daysAgo(days) })
      .where(eq(reviews.saveId, save.id));
  }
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

  it("calls a busy week 'this week' and shows only its games", async () => {
    const [ana, ben] = [await insertUser(db), await insertUser(db)];
    for (let i = 0; i < 6; i++) {
      const game = await insertGame(db, { title: `Week ${i}` });
      await logged(i === 0 ? ben.id : ana.id, game.id, 1);
    }
    await insertGame(db, { title: "Filler", popularity: 999 });
    const result = await popularThisWeek(db, { now: NOW, limit: 10 });
    expect(result.thisWeek).toBe(true);
    expect(result.games).toHaveLength(6);
    expect(titles(result.games)).not.toContain("Filler");
  });

  it("needs more than one player for 'this week'", async () => {
    const ana = await insertUser(db);
    for (let i = 0; i < 6; i++) {
      const game = await insertGame(db, { title: `Solo ${i}` });
      await logged(ana.id, game.id, 1);
    }
    expect((await popularThisWeek(db, { now: NOW, limit: 10 })).thisWeek).toBe(false);
  });

  it("doesn't count the saves a Steam sync makes for games already owned", async () => {
    const [ana, ben] = [await insertUser(db), await insertUser(db)];
    const backlog = [];
    for (let i = 0; i < 8; i++) backlog.push(await insertGame(db, { title: `Backlog ${i}` }));
    await applyPlaytime(
      db,
      ana.id,
      "steam",
      backlog.map((g, i) => ({
        gameId: g.id,
        externalGameId: String(i),
        minutesTotal: 600,
        lastPlayedAt: new Date("2019-01-01T00:00:00Z"),
      })),
      NOW,
    );
    await db.update(saves).set({ createdAt: daysAgo(1) });
    const logged1 = await insertGame(db, { title: "Really logged" });
    await logged(ben.id, logged1.id, 1);
    // Ana logs one of her Steam games properly: that counts.
    await logged(ana.id, backlog[3]!.id, 1, "Finally finished it.");
    await logged(ben.id, backlog[3]!.id, 1);

    const result = await popularThisWeek(db, { now: NOW, limit: 2 });
    expect(result.thisWeek).toBe(false);
    expect(titles(result.games)).toEqual(["Backlog 3", "Really logged"]);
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
    await db
      .update(saves)
      .set({ importedAt: daysAgo(0.5) })
      .where(eq(saves.id, imported.id));
    // A review written here days after importing the save is new.
    const later = await logged(ana.id, game.id, 0.4, "Wrote this here, later");
    await db
      .update(saves)
      .set({ importedAt: daysAgo(2) })
      .where(eq(saves.id, later.id));
    // Inserted last but written earliest: order follows when the review was written.
    await logged(ana.id, game.id, 5, "Oldest review");
    const blank = await logged(ana.id, game.id, 0.2, "x");
    await db.update(reviews).set({ body: "   " }).where(eq(reviews.saveId, blank.id));
    await logged(ana.id, dlc.id, 0.1, "Expansion review");

    const rows = await listFrontPageReviews(db, 10);
    expect(rows.map((r) => [r.body, r.hasSpoilers])).toEqual([
      ["Wrote this here, later", false],
      ["The sun explodes", true],
      ["Older review", false],
      ["Oldest review", false],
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

  it("shows a player other people's, first those they follow, and nobody they blocked", async () => {
    const [me, friend, stranger, blocked] = await Promise.all([
      insertUser(db),
      insertUser(db),
      insertUser(db),
      insertUser(db),
    ]);
    const game = await insertGame(db);
    const shelf = (userId: string, title: string) => createList(db, userId, { title }, game.id);
    await shelf(me.id, "Mine");
    const theirs = await shelf(friend.id, "A friend's");
    await db
      .update(lists)
      .set({ updatedAt: daysAgo(9) })
      .where(eq(lists.id, theirs.id));
    await shelf(stranger.id, "A stranger's");
    await shelf(blocked.id, "Not for me");
    await follow(db, me.id, friend.id);
    await blockUser(db, me.id, blocked.id);

    const shelves = await listRecentShelves(db, 10, me.id);
    expect(shelves.map((s) => s.title)).toEqual(["A friend's", "A stranger's"]);
  });
});
