import { games } from "@memcard/db/schema";
import { createTestDb, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  type CatalogueGame,
  type IgdbGame,
  IgdbProvider,
  mapIgdbGame,
  SEED_GAMES,
  SeedProvider,
  storeGames,
  syncCatalogue,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const igdbGame: IgdbGame = {
  id: 1942,
  slug: "the-witcher-3-wild-hunt",
  name: "The Witcher 3: Wild Hunt",
  cover: { image_id: "abc123" },
  first_release_date: 1431993600,
  game_type: 0,
  total_rating_count: 100,
  hypes: 5,
  platforms: [{ slug: "win", name: "PC (Microsoft Windows)", abbreviation: "PC" }],
  genres: [{ slug: "role-playing-rpg", name: "Role-playing (RPG)" }],
  involved_companies: [
    {
      developer: true,
      publisher: false,
      company: { slug: "cd-projekt-red", name: "CD Projekt RED" },
    },
    { developer: false, publisher: true, company: { slug: "cd-projekt", name: "CD Projekt" } },
  ],
};

describe("mapIgdbGame", () => {
  it("maps IGDB fields to the provider-neutral shape", () => {
    const g = mapIgdbGame(igdbGame);
    expect(g).toMatchObject({
      externalId: "1942",
      firstReleasedOn: "2015-05-19",
      kind: "main",
      popularity: 105,
      coverUrl: "https://images.igdb.com/igdb/image/upload/t_cover_big/abc123.jpg",
      developers: [{ slug: "cd-projekt-red", name: "CD Projekt RED" }],
      publishers: [{ slug: "cd-projekt", name: "CD Projekt" }],
    });
  });

  it("maps remakes and parents", () => {
    const g = mapIgdbGame({ ...igdbGame, id: 2, game_type: 8, parent_game: 1 });
    expect(g.kind).toBe("remake");
    expect(g.parentExternalId).toBe("1");
  });
});

describe("IgdbProvider", () => {
  it("authenticates, pages by id, and retries on 429", async () => {
    const calls: string[] = [];
    let gamesCalls = 0;
    const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      calls.push(u.startsWith("https://id.twitch.tv") ? "token" : `games:${init?.body}`);
      if (u.startsWith("https://id.twitch.tv")) {
        return Response.json({ access_token: "t", expires_in: 3600 });
      }
      gamesCalls++;
      if (gamesCalls === 1) return new Response("slow down", { status: 429 });
      return Response.json(gamesCalls === 2 ? [igdbGame] : []);
    }) as typeof fetch;

    const provider = new IgdbProvider({
      clientId: "id",
      clientSecret: "secret",
      fetch: fakeFetch,
      sleep: async () => {},
    });
    const pages: CatalogueGame[][] = [];
    for await (const page of provider.fetchGames()) pages.push(page);

    expect(pages).toHaveLength(1);
    expect(pages[0]?.[0]?.title).toBe("The Witcher 3: Wild Hunt");
    expect(calls[0]).toBe("token");
    expect(calls.filter((c) => c.startsWith("games"))).toHaveLength(2);
    expect(calls[1]).toContain("where id > 0");
  });

  it("is disabled without credentials", () => {
    expect(IgdbProvider.fromEnv({})).toBeNull();
  });
});

describe("storing games", () => {
  it("imports the seed catalogue idempotently and links remakes to originals", async () => {
    const first = await syncCatalogue(db, new SeedProvider());
    expect(first.created).toBe(SEED_GAMES.length);
    expect(first.linked).toBeGreaterThan(0);

    const second = await syncCatalogue(db, new SeedProvider());
    expect(second.created).toBe(0);
    expect(second.linked).toBe(0);

    const [remake] = await db
      .select()
      .from(games)
      .where(eq(games.slug, "final-fantasy-vii-remake"));
    const [original] = await db.select().from(games).where(eq(games.slug, "final-fantasy-vii"));
    expect(remake?.parentGameId).toBe(original?.id);
  });

  it("gives a different game with a colliding slug a suffix", async () => {
    await syncCatalogue(db, new SeedProvider());
    const [clash] = SEED_GAMES;
    // Same URL name, but a different game (other year, no shared store page).
    const other = { ...clash!, externalId: "x1", firstReleasedOn: "1999-01-01", links: [] };
    await storeGames(db, "other", [other]);
    const rows = await db
      .select({ slug: games.slug })
      .from(games)
      .where(eq(games.title, clash!.title));
    expect(rows.map((r) => r.slug).sort()).toEqual([clash!.slug, `${clash!.slug}-2`]);
  });
});
