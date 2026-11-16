import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addToList,
  createList,
  listSitemapGames,
  listSitemapLists,
  listSitemapProfiles,
  listSitemapReviews,
  logSave,
  SITEMAP_GAME_LIMIT,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

describe("sitemap", () => {
  it("lists only games with cover art", async () => {
    const withArt = await insertGame(db, { title: "With art" });
    await insertGame(db, { title: "No art", coverUrl: null });
    expect((await listSitemapGames(db)).map((g) => g.slug)).toEqual([withArt.slug]);
  });

  it("puts games players care about first, then the most popular, up to the cap", async () => {
    const player = await insertUser(db);
    const logged = await insertGame(db, { title: "Logged", popularity: 0 });
    const queued = await insertGame(db, { title: "Queued", popularity: 0 });
    const shelved = await insertGame(db, { title: "Shelved", popularity: 0 });
    const popular = await insertGame(db, { title: "Popular", popularity: 90 });
    const lessPopular = await insertGame(db, { title: "Less popular", popularity: 10 });
    const obscure = await insertGame(db, { title: "Obscure", popularity: 1 });
    await logSave(db, player.id, { gameId: logged.id, rating: 7 });
    await setStatus(db, player.id, queued.id, "queued");
    await createList(db, player.id, { title: "Favourites" }, shelved.id);

    const all = (await listSitemapGames(db)).map((g) => g.slug);
    expect(all.slice(0, 3).sort()).toEqual([logged.slug, queued.slug, shelved.slug].sort());
    expect(all.slice(3)).toEqual([popular.slug, lessPopular.slug, obscure.slug]);

    // The cap keeps the cared-about games and drops the least popular.
    const capped = (await listSitemapGames(db, 4)).map((g) => g.slug);
    expect(capped).toHaveLength(4);
    expect(capped).toContain(logged.slug);
    expect(capped.at(-1)).toBe(popular.slug);
    expect(SITEMAP_GAME_LIMIT).toBeLessThanOrEqual(50_000);
  });

  it("is empty for an empty catalogue", async () => {
    expect(await listSitemapGames(db)).toEqual([]);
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
