import { gameExternalIds, games } from "@memcard/db/schema";
import { createTestDb, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  contentLabels,
  genresFromTags,
  playerLabels,
  SeedProvider,
  type SteamItem,
  SteamProvider,
  SteamStoreClient,
  storeGames,
  syncCatalogue,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

describe("Steam mapping", () => {
  it("picks the main genre from the most voted tag, Indie last", () => {
    expect(genresFromTags(["Indie", "Souls-like", "Metroidvania", "Action"])).toEqual([
      "role-playing-rpg",
      "platform",
      "indie",
    ]);
    expect(genresFromTags(["Indie", "Casual"])).toEqual(["indie"]);
  });

  it("maps player categories, including online play", () => {
    expect(playerLabels([2, 1, 9, 38])).toEqual(["single-player", "co-op", "online-multiplayer"]);
  });

  it("keeps only the strongest violence level", () => {
    expect(
      contentLabels(["Blood and Gore", "Intense Violence", "Violence", "Strong Language"]),
    ).toEqual(["blood-and-gore", "strong-language", "intense-violence"]);
  });
});

/** A Steam store item as the batch API returns it. */
function item(appid: number, overrides: Partial<SteamItem> = {}): SteamItem {
  return {
    appid,
    item_type: 0,
    success: 1,
    visible: true,
    name: `Game™ ${appid}`,
    tags: [
      { tagid: 1, weight: 900 },
      { tagid: 2, weight: 800 },
      { tagid: 3, weight: 700 },
    ],
    categories: { supported_player_categoryids: [2] },
    reviews: { summary_filtered: { review_count: 50_000, percent_positive: 92 } },
    basic_info: {
      short_description: "Rock &amp; roll.",
      developers: [{ name: "Studio, Inc." }],
      publishers: [{ name: "Publisher LLC" }],
    },
    release: { steam_release_date: 1_600_000_000 },
    assets: {
      asset_url_format: `steam/apps/${appid}/\${FILENAME}`,
      library_capsule: "abc/library_capsule.jpg",
      library_capsule_2x: "abc/library_capsule_2x.jpg",
    },
    platforms: { windows: true, mac: true },
    game_rating: { rating: "m", descriptors: ["Blood and Gore", "Violence"], agency: 1 },
    ...overrides,
  };
}

function fakeSteam(items: SteamItem[], charts: number[]) {
  const fetchFn = (async (input: string | URL) => {
    const url = String(input);
    const json = (body: unknown) => Response.json(body);
    if (url.includes("GetMostPlayedGames"))
      return json({ response: { ranks: charts.map((appid) => ({ appid })) } });
    if (url.includes("featuredcategories"))
      return json({ top_sellers: { items: [] }, new_releases: { items: [] } });
    if (url.includes("steamspy")) return json({});
    if (url.includes("populartags")) {
      return json([
        { tagid: 1, name: "Souls-like" },
        { tagid: 2, name: "Open World" },
        { tagid: 3, name: "Third Person" },
      ]);
    }
    if (url.includes("GetItems")) {
      const input = JSON.parse(decodeURIComponent(url.split("input_json=")[1] ?? "{}"));
      const ids = new Set(input.ids.map((i: { appid: number }) => i.appid));
      const pegi = input.context.country_code === "GB";
      return json({
        response: {
          store_items: items
            .filter((it) => ids.has(it.appid))
            .map((it) =>
              pegi
                ? { ...it, game_rating: { rating: "16", descriptors: ["Violence"], agency: 2 } }
                : it,
            ),
        },
      });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  return new SteamStoreClient({ fetch: fetchFn, sleep: async () => {}, intervalMs: 0 });
}

describe("SteamProvider", () => {
  it("discovers charted games and describes them in the catalogue shape", async () => {
    const provider = new SteamProvider({ client: fakeSteam([item(10)], [10]), steamSpyPages: 0 });
    const pages = [];
    for await (const page of provider.fetchGames()) pages.push(...page);
    expect(pages).toHaveLength(1);
    const game = pages[0]!;
    expect(game).toMatchObject({
      externalId: "10",
      title: "Game 10",
      summary: "Rock & roll.",
      primaryGenre: "role-playing-rpg",
      coverUrl:
        "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/10/abc/library_capsule.jpg",
      firstReleasedOn: "2020-09-13",
      links: [{ kind: "steam", url: "https://store.steampowered.com/app/10/" }],
    });
    expect(game.developers).toEqual([{ slug: "studio", name: "Studio" }]);
    expect(game.tags.map((t) => t.slug)).toEqual(
      expect.arrayContaining([
        "soulslike",
        "open-world",
        "third-person",
        "single-player",
        "blood-and-gore",
        "violence",
        "esrb-m",
        "pegi-16",
      ]),
    );
  });

  it("filters out DLC, unreleased, adult-only, art-less and little-reviewed games", () => {
    const provider = new SteamProvider();
    expect(provider.accepts(item(1), false)).toBe(true);
    expect(provider.accepts(item(1, { item_type: 4 }), true)).toBe(false);
    expect(provider.accepts(item(1, { release: { is_coming_soon: true } }), true)).toBe(false);
    expect(provider.accepts(item(1, { content_descriptorids: [3] }), true)).toBe(false);
    expect(provider.accepts(item(1, { assets: {} }), true)).toBe(false);
    const obscure = item(1, {
      reviews: { summary_filtered: { review_count: 40, percent_positive: 95 } },
    });
    expect(provider.accepts(obscure, false)).toBe(false);
    expect(provider.accepts(obscure, true)).toBe(true); // charted games skip the threshold
    expect(provider.accepts(item(1), true, ["Anime", "Sexual Content"])).toBe(false);
  });
});

describe("importing from several sources", () => {
  it("links a discovered game to the curated one instead of duplicating or overwriting it", async () => {
    await syncCatalogue(db, new SeedProvider());
    const [before] = await db.select().from(games).where(eq(games.slug, "hades"));
    const steamHades = item(1145360, { name: "Hades (Steam)" });
    const provider = new SteamProvider({
      client: fakeSteam([steamHades], [1145360]),
      steamSpyPages: 0,
    });
    for await (const page of provider.fetchGames()) await storeGames(db, provider.name, page);

    const rows = await db.select().from(games).where(eq(games.id, before!.id));
    expect(rows[0]?.title).toBe("Hades"); // curated title kept
    expect(rows[0]?.firstReleasedOn).toBe(before?.firstReleasedOn);
    const mappings = await db
      .select()
      .from(gameExternalIds)
      .where(eq(gameExternalIds.gameId, before!.id));
    expect(mappings.map((m) => m.provider).sort()).toEqual(["seed", "steam"]);
    const count = await db.select().from(games).where(eq(games.title, "Hades (Steam)"));
    expect(count).toHaveLength(0);
  });
});

describe("matching by title and year", () => {
  it("treats the same title released the same year as the same game", async () => {
    await syncCatalogue(db, new SeedProvider());
    const [curated] = await db.select().from(games).where(eq(games.slug, "super-metroid"));
    const steamCopy = item(999_001, {
      name: "Super Metroid",
      release: { steam_release_date: Date.UTC(1994, 5, 1) / 1000 },
    });
    const provider = new SteamProvider({
      client: fakeSteam([steamCopy], [999_001]),
      steamSpyPages: 0,
    });
    for await (const page of provider.fetchGames()) await storeGames(db, provider.name, page);
    expect(await db.select().from(games).where(eq(games.title, "Super Metroid"))).toHaveLength(1);
    const mappings = await db
      .select()
      .from(gameExternalIds)
      .where(eq(gameExternalIds.gameId, curated!.id));
    expect(mappings.map((m) => m.provider).sort()).toEqual(["seed", "steam"]);
  });
});
