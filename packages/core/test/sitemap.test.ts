import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addToList,
  countSitemapGameParts,
  createList,
  listSitemapGames,
  listSitemapLists,
  listSitemapProfiles,
  listSitemapReviews,
  logSave,
  SITEMAP_GAMES_PER_PART,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

describe("sitemap", () => {
  it("lists only games with cover art, in parts", async () => {
    const withArt = await insertGame(db, { title: "With art" });
    await insertGame(db, { title: "No art", coverUrl: null });

    expect(await countSitemapGameParts(db)).toBe(1);
    expect((await listSitemapGames(db, 0)).map((g) => g.slug)).toEqual([withArt.slug]);
    expect(await listSitemapGames(db, 1)).toEqual([]);
    expect(SITEMAP_GAMES_PER_PART).toBeLessThanOrEqual(50_000);
  });

  it("needs no parts for an empty catalogue", async () => {
    expect(await countSitemapGameParts(db)).toBe(0);
  });

  it("lists people who saved something, and saves with a written review", async () => {
    const game = await insertGame(db);
    const active = await insertUser(db, { handle: "active" });
    await insertUser(db, { handle: "lurker" });
    const reviewed = await logSave(db, active.id, {
      gameId: game.id,
      rating: 8,
      review: { body: "Loved every minute.", hasSpoilers: false },
    });
    await logSave(db, active.id, { gameId: game.id, rating: 6 });

    const profiles = await listSitemapProfiles(db);
    expect(profiles.map((p) => p.handle)).toEqual(["active"]);
    expect(profiles[0]?.updatedAt).toBeInstanceOf(Date);
    expect((await listSitemapReviews(db)).map((r) => r.saveId)).toEqual([reviewed.id]);
  });

  it("lists shelves with games on them, under their owner's handle", async () => {
    const owner = await insertUser(db, { handle: "curator" });
    const game = await insertGame(db);
    const full = await createList(db, owner.id, { title: "Favourites" }, game.id);
    await createList(db, owner.id, { title: "Empty for now" });
    expect(await listSitemapLists(db)).toEqual([
      { id: full.id, handle: "curator", updatedAt: expect.any(Date) },
    ]);
    // Adding a game puts an empty shelf in too.
    const later = await createList(db, owner.id, { title: "Later" });
    await addToList(db, owner.id, later.id, game.id);
    expect((await listSitemapLists(db)).map((l) => l.id).sort()).toEqual(
      [full.id, later.id].sort(),
    );
  });
});
