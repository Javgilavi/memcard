import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  countSitemapGameParts,
  listSitemapGames,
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
});
