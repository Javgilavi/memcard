import { gameSeries, games, series } from "@memcard/db/schema";
import { createTestDb, resetDb } from "@memcard/db/testing";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  type CatalogueGame,
  SEED_GAMES,
  SeedProvider,
  slugify,
  storeGames,
  storeSeries,
  studioSlug,
  syncCatalogue,
  syncSeries,
  WikidataProvider,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const WD = "http://www.wikidata.org/entity/";
const uri = (id: string) => ({ value: WD + id });

/** A game as Wikidata would give it, which is all it takes to have one. */
const bare = (externalId: string, title: string): CatalogueGame => ({
  externalId,
  slug: slugify(title),
  title,
  summary: "",
  coverUrl: null,
  firstReleasedOn: null,
  kind: "main",
  parentExternalId: null,
  popularity: 0,
  platforms: [],
  genres: [],
  primaryGenre: null,
  tags: [],
  developers: [],
  publishers: [],
  links: [],
});

/** Stores games called after their ids. */
const haveGames = (...ids: string[]) =>
  storeGames(
    db,
    "wikidata",
    ids.map((id) => bare(id, `Game ${id}`)),
  );

/** What Wikidata says: series by name, each with its games' ids. */
const said = (all: Record<string, string[]>) =>
  Object.entries(all).flatMap(([name, ids]) =>
    ids.map((externalId) => ({ externalId, series: { slug: slugify(name), name } })),
  );

/** What's stored: each series' address and its games' titles. */
async function stored() {
  const rows = await db
    .select({ slug: series.slug, title: games.title })
    .from(series)
    .leftJoin(gameSeries, eq(gameSeries.seriesId, series.id))
    .leftJoin(games, eq(games.id, gameSeries.gameId))
    .orderBy(asc(series.slug), asc(games.title));
  const all: Record<string, (string | null)[]> = {};
  for (const { slug, title } of rows) all[slug] = [...(all[slug] ?? []), title];
  return all;
}

it("asks Wikidata which games are in which series, and what those are called", async () => {
  const asked: string[] = [];
  const fetchFn = (async (_url: string, init?: RequestInit) => {
    const query = new URLSearchParams(String(init?.body)).get("query") ?? "";
    asked.push(query);
    const bindings = query.includes("?label")
      ? [
          { c: uri("Q10"), label: { value: "Pokémon" } },
          { c: uri("Q11"), label: { value: "Q11" } },
          { c: uri("Q12"), label: { value: "ポケモン" } },
        ]
      : ["Q10", "Q11", "Q12", "Q13"].map((c) => ({ g: uri("Q1"), c: uri(c) }));
    return Response.json({ results: { bindings } });
  }) as typeof fetch;
  // Not those without a name, or with one that can't be part of an address.
  expect(await new WikidataProvider({ fetch: fetchFn }).fetchSeries()).toEqual([
    { externalId: "Q1", series: { slug: "pokemon", name: "Pokémon" } },
  ]);
  expect(asked).toHaveLength(2);
  expect(asked.every((query) => query.includes("wdt:P179"))).toBe(true);
});

it("writes accents without them in addresses, except in the studios' that already exist", () => {
  expect(slugify("Pokémon Red & Blue!")).toBe("pokemon-red-blue");
  expect(slugify("Ōkami")).toBe("okami");
  expect(studioSlug("Ubisoft Montréal")).toBe("ubisoft-montre-al");
  expect(studioSlug("Rockstar North")).toBe("rockstar-north");
});

describe("storing series", () => {
  it("needs two of our games, and leaves out the ones we don't have", async () => {
    await haveGames("Q1", "Q2", "Q3");
    const now = await storeSeries(
      db,
      "wikidata",
      said({ Mario: ["Q1", "Q2", "Q1"], Alone: ["Q3"], "Half known": ["Q3", "Q99"] }),
    );
    expect(now).toEqual({ series: 1, games: 2, largest: [{ name: "Mario", games: 2 }] });
    expect(await stored()).toEqual({ mario: ["Game Q1", "Game Q2"] });
  });

  it("follows what Wikidata says from week to week", async () => {
    await haveGames("Q1", "Q2", "Q3", "Q4");
    const week = (all: Record<string, string[]>) => storeSeries(db, "wikidata", said(all));
    await week({ Mario: ["Q1", "Q2", "Q3"], Zelda: ["Q3", "Q4"] });
    const [mario] = await db.select().from(series).where(eq(series.slug, "mario"));
    // Q3 was never a Mario game, and Zelda is called something else now.
    await week({ Mario: ["Q1", "Q2"], "The Legend of Zelda": ["Q3", "Q4"] });
    expect(await stored()).toEqual({
      mario: ["Game Q1", "Game Q2"],
      "the-legend-of-zelda": ["Game Q3", "Game Q4"],
    });
    // The same one as before, not another with its name.
    expect((await db.select().from(series).where(eq(series.slug, "mario")))[0]).toEqual(mario);
  });

  it("doesn't believe an answer that takes most of them away", async () => {
    await haveGames("Q1", "Q2", "Q3", "Q4", "Q5");
    await storeSeries(db, "wikidata", said({ Mario: ["Q1", "Q2", "Q3", "Q4", "Q5"] }));
    await expect(storeSeries(db, "wikidata", said({ Mario: ["Q1", "Q2"] }))).rejects.toThrow(
      "Only 2 games in series, of the 5 there are",
    );
    await expect(storeSeries(db, "wikidata", [])).rejects.toThrow("Only 0");
    expect((await stored()).mario).toHaveLength(5);
  });

  it("gives the curated games theirs, which Wikidata adds to and doesn't take away", async () => {
    const seed = new SeedProvider();
    await syncCatalogue(db, seed);
    const now = await syncSeries(db, seed);
    const before = await stored();
    expect(now?.series).toBe(Object.keys(before).length);
    expect(before.portal).toEqual(["Portal", "Portal 2"]);
    // Every one in the file is worth its page.
    for (const [slug, titles] of Object.entries(before))
      expect(titles.length, slug).toBeGreaterThan(1);
    const named = new Set((await seed.fetchSeries()).map((entry) => entry.series.slug));
    expect(Object.keys(before).sort()).toEqual([...named].sort());

    // Wikidata knows both of them, one more, and a wider series; it says nothing of the others.
    const known = SEED_GAMES.filter((game) => game.slug.startsWith("portal"));
    await storeGames(db, "wikidata", [
      ...known.map((game) => ({ ...game, externalId: `Q-${game.slug}` })),
      ...SEED_GAMES.map((game) => ({ ...game, externalId: `Q-${game.slug}` })),
      bare("Q-bridge", "Bridge Constructor Portal"),
    ]);
    const rest = (await seed.fetchSeries())
      .filter((entry) => entry.series.slug !== "hades")
      .map((entry) => ({ ...entry, externalId: `Q-${entry.externalId}` }));
    await storeSeries(db, "wikidata", [
      ...rest,
      ...said({
        Portal: ["Q-bridge"],
        "Valve's worlds": ["Q-portal", "Q-portal-2", "Q-half-life", "Q-bridge"],
      }),
    ]);
    expect(await stored()).toEqual({
      ...before,
      portal: ["Bridge Constructor Portal", "Portal", "Portal 2"],
      "valve-s-worlds": ["Bridge Constructor Portal", "Half-Life", "Portal", "Portal 2"],
    });
    // The seed comes again with every deployment, and adds nothing it hadn't said.
    const after = await stored();
    await syncSeries(db, seed);
    expect(await stored()).toEqual(after);
  });
});
