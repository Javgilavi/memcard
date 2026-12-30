import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gameLinks, games } from "@memcard/db/schema";
import { createTestDb, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  mapIgdbGame,
  SEED_GAMES,
  SeedProvider,
  storeGames,
  storeKindForUrl,
  syncCatalogue,
  tagRef,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const coversDir = fileURLToPath(new URL("../../../apps/web/public/covers/", import.meta.url));

describe("seed catalogue", () => {
  it("has a cover file for every game", () => {
    const missing = SEED_GAMES.filter(
      (g) => !g.coverUrl || !existsSync(coversDir + g.coverUrl.replace("/covers/", "")),
    );
    expect(missing.map((g) => g.slug)).toEqual([]);
  });

  it("has the small copies cards use for every cover (pnpm covers:sizes)", () => {
    const covers = readdirSync(coversDir).filter((name) => name.endsWith(".webp"));
    for (const width of ["w160", "w320"]) {
      expect(readdirSync(`${coversDir}${width}`).sort(), width).toEqual(covers.sort());
    }
  });

  it("describes the games other sources found, and keeps their address", async () => {
    const [zelda, remake] = SEED_GAMES.filter(
      (g) => g.title === "The Legend of Zelda: Ocarina of Time",
    );
    if (!zelda || !remake) throw new Error("No games");
    const bare = { coverUrl: null, summary: "", tags: [], links: [] };
    await storeGames(db, "wikidata", [
      { ...remake, ...bare, externalId: "Q2", parentExternalId: null, slug: "zelda-again" },
      { ...zelda, ...bare, externalId: "Q1", slug: "zelda" },
    ]);
    await syncCatalogue(db, new SeedProvider());
    const found = await db
      .select({ slug: games.slug, coverUrl: games.coverUrl, summary: games.summary })
      .from(games)
      .where(eq(games.title, zelda.title))
      .orderBy(games.firstReleasedOn);
    expect(found).toEqual([
      { slug: "zelda", coverUrl: zelda.coverUrl, summary: zelda.summary },
      { slug: "zelda-again", coverUrl: remake.coverUrl, summary: remake.summary },
    ]);
  });

  it("has labels we drew that make way for real art, whoever comes first", async () => {
    const game = SEED_GAMES.find((g) => g.slug === "mario-kart-wii");
    if (!game) throw new Error("No game");
    expect(game.coverUrl).toBe("/covers/label-mario-kart-wii.webp");
    const cover = async () => (await db.select({ url: games.coverUrl }).from(games))[0]?.url;
    const art = "https://images.igdb.com/igdb/image/upload/t_cover_big/abc123.jpg";
    const official = { ...game, externalId: "7", parentExternalId: null, coverUrl: art };

    await storeGames(db, "seed", [game]);
    expect(await cover()).toBe(game.coverUrl);
    await storeGames(db, "igdb", [{ ...official, coverUrl: null, summary: "Theirs." }]);
    expect(await cover()).toBe(game.coverUrl);
    await storeGames(db, "igdb", [official]);
    expect(await cover()).toBe(art);
    await storeGames(db, "seed", [game]);
    expect(await cover()).toBe(art);
    // Art of our own, once there is some, does win: the curated games know best.
    await storeGames(db, "seed", [{ ...game, coverUrl: "/covers/mario-kart-wii.webp" }]);
    expect(await cover()).toBe("/covers/mario-kart-wii.webp");
    await storeGames(db, "igdb", [official]);
    expect(await cover()).toBe("/covers/mario-kart-wii.webp");
  });

  it("only links to Steam pages by exact app id", () => {
    for (const game of SEED_GAMES) {
      for (const link of game.links) {
        expect(link.kind).toBe("steam");
        expect(link.url).toMatch(/^https:\/\/store\.steampowered\.com\/app\/\d+\/$/);
      }
    }
  });

  it("stores links and replaces them on re-import", async () => {
    await syncCatalogue(db, new SeedProvider());
    const [hades] = await db.select().from(games).where(eq(games.slug, "hades"));
    const links = await db.select().from(gameLinks).where(eq(gameLinks.gameId, hades!.id));
    expect(links).toEqual([
      {
        askedAt: null,
        gameId: hades!.id,
        kind: "steam",
        url: "https://store.steampowered.com/app/1145360/",
      },
    ]);

    await syncCatalogue(db, new SeedProvider());
    expect(await db.select().from(gameLinks).where(eq(gameLinks.gameId, hades!.id))).toHaveLength(
      1,
    );
  });
});

describe("storeKindForUrl", () => {
  it.each([
    ["https://store.steampowered.com/app/620/", "steam"],
    ["https://store.epicgames.com/en-US/p/hades", "epic"],
    ["https://www.gog.com/en/game/disco_elysium", "gog"],
    ["https://store.playstation.com/en-us/concept/1", "playstation"],
    ["https://www.xbox.com/en-US/games/store/x/1", "xbox"],
    ["https://www.nintendo.com/us/store/products/x/", "nintendo"],
    ["https://mossmouth.itch.io/spelunky", "itch"],
  ])("%s → %s", (url, kind) => {
    expect(storeKindForUrl(url)).toBe(kind);
  });

  it("rejects look-alike hosts and non-web schemes", () => {
    expect(storeKindForUrl("https://steampowered.com.evil.example/app/1")).toBeNull();
    expect(storeKindForUrl("javascript:alert(1)")).toBeNull();
    expect(storeKindForUrl("not a url")).toBeNull();
  });
});

describe("IGDB websites", () => {
  it("keeps store links and drops the rest", () => {
    const game = mapIgdbGame({
      id: 1,
      slug: "x",
      name: "X",
      websites: [
        { url: "https://store.steampowered.com/app/1/" },
        { url: "https://twitter.com/x" },
        { url: "https://www.gog.com/game/x" },
      ],
    });
    expect(game.links.map((l) => l.kind)).toEqual(["steam", "gog"]);
  });
});

describe("labels and main genre", () => {
  it("imports labels and the main genre from the seed", async () => {
    const { gameTags, genres, tags } = await import("@memcard/db/schema");
    await syncCatalogue(db, new SeedProvider());
    const [elden] = await db.select().from(games).where(eq(games.slug, "elden-ring"));
    const [genre] = await db.select().from(genres).where(eq(genres.id, elden!.primaryGenreId!));
    expect(genre?.slug).toBe("role-playing-rpg");
    const labels = await db
      .select({ slug: tags.slug })
      .from(gameTags)
      .innerJoin(tags, eq(tags.id, gameTags.tagId))
      .where(eq(gameTags.gameId, elden!.id));
    expect(labels.map((l) => l.slug)).toEqual(
      expect.arrayContaining(["third-person", "soulslike", "esrb-m", "pegi-16", "goty"]),
    );
  });

  it("knows every label the seed uses", () => {
    for (const game of SEED_GAMES) {
      for (const t of game.tags) expect(tagRef(t.slug), `${game.slug}: ${t.slug}`).not.toBeNull();
    }
  });
});
