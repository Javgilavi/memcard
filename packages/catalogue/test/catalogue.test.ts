import { games, gameTags, tags } from "@memcard/db/schema";
import { createTestDb, resetDb } from "@memcard/db/testing";
import { eq, sql } from "drizzle-orm";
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
      const isToken = new URL(String(url)).host === "id.twitch.tv";
      calls.push(isToken ? "token" : `games:${init?.body}`);
      if (isToken) {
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

  it("rewrites nothing when the same games are imported again", async () => {
    // Every rewritten row leaves a dead copy behind until the table is compacted; repeat
    // imports of 175k games used to fill the database's storage that way.
    const versions = async () => {
      const rows = await db.execute<{ t: string; v: string }>(sql`
        select 'games' as t, string_agg(xmin::text, ',' order by id) as v from games
        union all select 'genres', string_agg(xmin::text, ',' order by game_id, genre_id) from game_genres
        union all select 'companies', string_agg(xmin::text, ',' order by game_id, company_id, role) from game_companies
        union all select 'links', string_agg(xmin::text, ',' order by game_id, kind) from game_links
        union all select 'tags', string_agg(xmin::text, ',' order by game_id, tag_id) from game_tags
        union all select 'platforms', string_agg(xmin::text, ',' order by game_id, platform_id) from game_platforms
        union all select 'ids', string_agg(xmin::text, ',' order by provider, external_id) from game_external_ids
        union all select 'refs', string_agg(xmin::text, ',' order by slug) from companies`);
      return Object.fromEntries(rows.map((r) => [r.t, r.v]));
    };
    await syncCatalogue(db, new SeedProvider());
    const before = await versions();
    expect(before.links).toBeTruthy();
    await syncCatalogue(db, new SeedProvider());
    expect(await versions()).toEqual(before);

    // A real change still lands, and only on that game.
    const [game] = SEED_GAMES;
    await storeGames(db, "seed", [{ ...game!, genres: [], links: [], popularity: 1 }]);
    const [row] = await db.select().from(games).where(eq(games.slug, game!.slug));
    expect(row?.popularity).toBe(1);
    const after = await versions();
    expect(after.genres).not.toEqual(before.genres);
    expect(after.platforms).toEqual(before.platforms);
  });

  it("keeps a cover and summary another step added when a bare source is imported again", async () => {
    const [seedGame] = SEED_GAMES;
    const bare = { ...seedGame!, externalId: "Q1", coverUrl: null, summary: "", links: [] };
    await storeGames(db, "wikidata", [bare]);
    // As the Steam art step does for games Wikidata found.
    await db
      .update(games)
      .set({ coverUrl: "https://example.com/art.jpg", summary: "From Steam." })
      .where(eq(games.slug, bare.slug));

    await storeGames(db, "wikidata", [{ ...bare, popularity: 3 }]);
    const [row] = await db.select().from(games).where(eq(games.slug, bare.slug));
    expect(row).toMatchObject({
      coverUrl: "https://example.com/art.jpg",
      summary: "From Steam.",
      popularity: 3,
    });
  });

  it("only takes labels away when nobody else has described the game", async () => {
    const [seedGame] = SEED_GAMES;
    const label = (slug: string) => ({ slug, name: slug, category: "style" as const });
    const game: CatalogueGame = {
      ...seedGame!,
      externalId: "1",
      slug: "shared",
      title: "Shared",
      genres: [],
      tags: [label("soulslike"), label("stealth")],
      links: [{ kind: "steam", url: "https://store.steampowered.com/app/1/" }],
    };
    const labels = async () => {
      const rows = await db
        .select({ slug: tags.slug })
        .from(gameTags)
        .innerJoin(tags, eq(tags.id, gameTags.tagId));
      return rows.map((row) => row.slug).sort();
    };
    // On its own, a source has the last word on what it said before.
    await storeGames(db, "igdb", [game]);
    await storeGames(db, "igdb", [{ ...game, tags: [label("soulslike")] }]);
    expect(await labels()).toEqual(["soulslike"]);

    // IGDB doesn't know who else's labels are wrong, only which ones it doesn't have itself.
    await db.delete(games);
    await storeGames(db, "steam", [game]);
    await storeGames(db, "igdb", [{ ...game, tags: [label("horror")] }]);
    expect(await labels()).toEqual(["horror", "soulslike", "stealth"]);

    // The curated seed knows every label, and which ones a game shouldn't have.
    await storeGames(db, "seed", [{ ...game, tags: [label("horror")] }]);
    expect(await labels()).toEqual(["horror"]);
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
