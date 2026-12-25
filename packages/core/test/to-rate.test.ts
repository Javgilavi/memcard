import { libraryEntries, saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  applyPlaytime,
  connectAccount,
  countGamesToRate,
  follow,
  getGameBySlug,
  listDiary,
  listFeed,
  listGamesToRate,
  logPlaySession,
  logSave,
  rateGame,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const NOW = new Date("2026-12-20T12:00:00Z");
const LONG_AGO = new Date("2024-03-01T12:00:00Z");

/** A connected Steam library, read for the first time: title → minutes played. */
async function steamLibrary(
  userId: string,
  library: Record<string, number>,
  lastPlayedAt = LONG_AGO,
) {
  await connectAccount(db, userId, {
    provider: "steam",
    externalId: `steam-${userId}`,
    displayName: "Someone",
  });
  const games = await Promise.all(Object.keys(library).map((title) => insertGame(db, { title })));
  await applyPlaytime(
    db,
    userId,
    "steam",
    games.map((game, i) => ({
      gameId: game.id,
      externalGameId: String(i),
      minutesTotal: Object.values(library)[i]!,
      lastPlayedAt,
    })),
    NOW,
  );
  return games;
}

const titles = async (userId: string, options = {}) =>
  (await listGamesToRate(db, userId, options)).games.map((g) => g.title);

describe("listGamesToRate", () => {
  it("has what was played and never rated, the longest played first", async () => {
    const user = await insertUser(db);
    await steamLibrary(user.id, { "An evening": 90, "A year": 6000, "Ten minutes": 10 });
    // Without a known time, after the ones with it.
    const finished = await insertGame(db, { title: "Finished somewhere" });
    await setStatus(db, user.id, finished.id, "finished");
    const typed = await insertGame(db, { title: "Typed by hand" });
    await logPlaySession(db, user.id, { gameId: typed.id, playedOn: "2026-12-01", minutes: 600 });

    expect(await listGamesToRate(db, user.id)).toMatchObject({
      total: 4,
      games: [
        { title: "A year", minutes: 6000 },
        { title: "Typed by hand", minutes: 600 },
        { title: "An evening", minutes: 90 },
        { title: "Finished somewhere", minutes: null },
      ],
    });
    expect(await countGamesToRate(db, user.id)).toBe(4);
  });

  it("leaves out what's rated, still to play, just begun, or someone else's", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    const [rated, queued, wanted, begun, theirs] = await Promise.all(
      Array.from({ length: 5 }, () => insertGame(db)),
    );
    await logSave(db, user.id, { gameId: rated!.id, rating: 7 });
    // A replay without a rating doesn't bring it back.
    await logSave(db, user.id, { gameId: rated!.id, isReplay: true });
    await setStatus(db, user.id, queued!.id, "queued");
    await setStatus(db, user.id, wanted!.id, "wishlist");
    await logPlaySession(db, user.id, { gameId: begun!.id, playedOn: "2026-12-01", minutes: 120 });
    await setStatus(db, other.id, theirs!.id, "finished");

    expect(await listGamesToRate(db, user.id)).toEqual({ games: [], total: 0 });
    expect(await countGamesToRate(db, user.id)).toBe(0);
    // Hours into it, there's something to say about a game in progress too.
    await logPlaySession(db, user.id, { gameId: begun!.id, playedOn: "2026-12-02", minutes: 240 });
    expect((await listGamesToRate(db, user.id)).games).toMatchObject([{ minutes: 360 }]);
  });

  it("goes on where the player left it: without the skipped ones, a few at a time", async () => {
    const user = await insertUser(db);
    const [first, second] = await steamLibrary(user.id, { First: 300, Second: 200, Third: 100 });
    expect(await listGamesToRate(db, user.id, { limit: 2 })).toMatchObject({
      total: 3,
      games: [{ title: "First" }, { title: "Second" }],
    });
    expect(await titles(user.id, { skip: [first!.id.slice(0, 6)] })).toEqual(["Second", "Third"]);
    const skip = [first!.id, second!.id];
    expect(await listGamesToRate(db, user.id, { skip })).toMatchObject({
      total: 1,
      games: [{ title: "Third" }],
    });
    expect(await countGamesToRate(db, user.id, { skip })).toBe(1);
    // Anything that isn't an id (the list comes from a cookie) skips nothing.
    expect(await titles(user.id, { skip: ["%", "", "'; drop", "zzzzzzzz"] })).toHaveLength(3);
  });
});

describe("rateGame", () => {
  it("rates an imported game and touches nothing else", async () => {
    const [user, friend] = await Promise.all([insertUser(db), insertUser(db)]);
    await follow(db, friend.id, user.id);
    const [game] = await steamLibrary(user.id, { "From Steam": 900 });
    const mine = and(eq(saves.userId, user.id), eq(saves.gameId, game!.id));
    const [before] = await db.select().from(saves).where(mine);

    await rateGame(db, user.id, game!.id, 9);
    const after = await db.select().from(saves).where(mine);
    expect(after).toEqual([{ ...before, rating: 9, updatedAt: expect.any(Date) }]);
    const [entry] = await db.select().from(libraryEntries);
    expect(entry).toMatchObject({ status: "paused" });
    expect((await getGameBySlug(db, game!.slug))?.stats).toMatchObject({ ratingCount: 1 });
    // In the diary, though nobody knows when it was.
    expect(await listDiary(db, user.id)).toMatchObject([{ rating: 9, day: null }]);
    // A hundred of these would bury everyone else.
    expect(await listFeed(db, friend.id)).toEqual([]);
    expect(await countGamesToRate(db, user.id)).toBe(0);

    // Changed, then taken back.
    await rateGame(db, user.id, game!.id, 6);
    expect(await db.select().from(saves).where(mine)).toMatchObject([{ rating: 6 }]);
    await rateGame(db, user.id, game!.id, null);
    expect(await titles(user.id)).toEqual(["From Steam"]);
    expect((await getGameBySlug(db, game!.slug))?.stats).toMatchObject({ ratingCount: 0 });
  });

  it("gives a game that only has a status a save, as played some time ago", async () => {
    const [user, friend] = await Promise.all([insertUser(db), insertUser(db)]);
    await follow(db, friend.id, user.id);
    const game = await insertGame(db);
    await setStatus(db, user.id, game.id, "dropped");
    await rateGame(db, user.id, game.id, null);
    expect(await db.select().from(saves)).toEqual([]);

    await rateGame(db, user.id, game.id, 3, { now: NOW });
    await rateGame(db, user.id, game.id, 4, { now: NOW });
    expect(await db.select().from(saves)).toMatchObject([
      { rating: 4, importedAt: NOW, finishedOn: null, startedOn: null },
    ]);
    expect(await db.select().from(libraryEntries)).toMatchObject([{ status: "dropped" }]);
    expect(await listFeed(db, friend.id)).toEqual([]);
  });

  it("rates the latest of several playthroughs", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    const first = await logSave(db, user.id, { gameId: game.id });
    await db.update(saves).set({ createdAt: LONG_AGO }).where(eq(saves.id, first.id));
    const second = await logSave(db, user.id, { gameId: game.id, isReplay: true });
    await rateGame(db, user.id, game.id, 8);
    const rows = await db.select().from(saves);
    expect(rows.find((s) => s.id === first.id)?.rating).toBeNull();
    expect(rows.find((s) => s.id === second.id)?.rating).toBe(8);
  });

  it("refuses a rating off the scale, and a game they haven't played", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await setStatus(db, user.id, game.id, "wishlist");
    await expect(rateGame(db, user.id, game.id, 8)).rejects.toMatchObject({ code: "not_found" });
    await setStatus(db, user.id, game.id, "finished");
    for (const rating of [0, 11, 2.5, Number.NaN])
      await expect(rateGame(db, user.id, game.id, rating)).rejects.toMatchObject({
        code: "invalid",
      });
    await expect(rateGame(db, user.id, "hades", 8)).rejects.toMatchObject({ code: "invalid" });
    const other = await insertUser(db);
    await expect(rateGame(db, other.id, game.id, 8)).rejects.toMatchObject({ code: "not_found" });
    expect(await db.select().from(saves)).toEqual([]);
  });
});
