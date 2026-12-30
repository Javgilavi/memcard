import { gameSeries, series } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addToList,
  createList,
  deleteSave,
  listSitemapGames,
  listSitemapGamesLike,
  listSitemapLists,
  listSitemapProfiles,
  listSitemapReviews,
  listSitemapSeries,
  logSave,
  SITEMAP_KNOWN_GAMES,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

describe("sitemap", () => {
  it("lists the best-known games and the ones players logged, none that Browse leaves out", async () => {
    const known = await insertGame(db, { title: "Known", popularity: 90 });
    const lesser = await insertGame(db, { title: "Lesser known", popularity: 5 });
    await insertGame(db, { title: "No art", coverUrl: null, popularity: 35 });
    const slugs = async (limit?: number) => (await listSitemapGames(db, limit)).map((g) => g.slug);

    expect(await slugs()).toEqual([known.slug, lesser.slug]);
    expect(await slugs(1)).toEqual([known.slug]);
    // Someone logs it: now its page has something to say.
    const player = await insertUser(db);
    const { id } = await logSave(db, player.id, { gameId: lesser.id });
    expect(await slugs(1)).toEqual([known.slug, lesser.slug]);
    await deleteSave(db, player.id, id);
    expect(await slugs(1)).toEqual([known.slug]);
    // One sitemap file may hold 50,000 addresses.
    expect(SITEMAP_KNOWN_GAMES).toBeLessThan(50_000);
  });

  it("lists the series and the lists of games like another that people look for", async () => {
    const make = async (slug: string, popularities: number[]) => {
      const [made] = await db.insert(series).values({ slug, name: slug }).returning();
      for (const popularity of popularities) {
        const game = await insertGame(db, { slug: `${slug}-${popularity}`, popularity });
        await db.insert(gameSeries).values({ seriesId: made!.id, gameId: game.id });
      }
    };
    await make("quiet", [10, 12, 11]);
    await make("famous", [5, 95, 0]);
    // Two games are in order as they are.
    await make("short", [99, 98]);
    expect(await listSitemapSeries(db)).toEqual([{ slug: "famous" }, { slug: "quiet" }]);
    expect(await listSitemapSeries(db, 1)).toEqual([{ slug: "famous" }]);

    await insertGame(db, { title: "No art", coverUrl: null, popularity: 35 });
    expect(await listSitemapGamesLike(db, 3)).toEqual([
      { slug: "short-99" },
      { slug: "short-98" },
      { slug: "famous-95" },
    ]);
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
