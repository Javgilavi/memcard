import { gameExternalIds, gamePlatforms, games, platforms } from "@memcard/db/schema";
import { createTestDb, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  enrichFromSteam,
  popularityFromSitelinks,
  SteamProvider,
  storeGames,
  syncCatalogue,
  WikidataProvider,
} from "../src/index.ts";
import { fakeSteam, item } from "./steam-fixtures.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const WD = "http://www.wikidata.org/entity/";
const lit = (value: string | number) => ({ value: String(value) });
const ids = (...qids: string[]) => lit(qids.map((q) => WD + q).join("|"));

/** One row of the games query, as SPARQL JSON returns it. */
function row(qid: string, title: string, extra: Record<string, { value: string }> = {}) {
  return { g: lit(WD + qid), title: lit(title), sitelinks: lit(0), ...extra };
}

/** A fake SPARQL endpoint: the games query and the companies query. */
function fakeWikidata(rows: unknown[], companies: [string, string][] = []) {
  let queries = 0;
  const fetchFn = (async (_url: string, init?: RequestInit) => {
    queries++;
    const query = new URLSearchParams(String(init?.body)).get("query") ?? "";
    const bindings = query.includes("?c ")
      ? companies.map(([q, label]) => ({ c: lit(WD + q), label: lit(label) }))
      : rows;
    return Response.json({ results: { bindings } });
  }) as typeof fetch;
  return { fetchFn, queries: () => queries };
}

describe("Wikidata provider", () => {
  it("maps platforms, genres, labels, companies and Steam links; skips adult games", async () => {
    const { fetchFn } = fakeWikidata(
      [
        row("Q1", "Big Shooter", {
          released: lit("2013-09-17T00:00:00Z"),
          sitelinks: lit(120),
          steamId: lit("271590"),
          platforms: ids("Q1406", "Q5014725", "Q999999"),
          genres: ids("Q185029", "Q23916"),
          developers: ids("Q50"),
          publishers: ids("Q51"),
        }),
        row("Q2", "Quiet Puzzle", { sitelinks: lit(2), genres: ids("Q54767") }),
        row("Q3", "Adult Thing", { genres: ids("Q1046788") }),
        row("Q4", "Q4"), // no real name
        row("Q5", "Old Thing", { released: lit("1066-01-01T00:00:00Z") }),
      ],
      [
        ["Q50", "Rockstar North Ltd."],
        ["Q51", "Rockstar Games"],
      ],
    );
    const pages = [];
    for await (const page of new WikidataProvider({ fetch: fetchFn }).fetchGames())
      pages.push(page);
    const all = pages.flat();
    expect(all.map((g) => g.title)).toEqual(["Big Shooter", "Quiet Puzzle", "Old Thing"]);

    const big = all[0]!;
    expect(big).toMatchObject({
      externalId: "Q1",
      slug: "big-shooter",
      firstReleasedOn: "2013-09-17",
      coverUrl: null,
      primaryGenre: "shooter",
      popularity: popularityFromSitelinks(120),
      links: [{ kind: "steam", url: "https://store.steampowered.com/app/271590/" }],
    });
    expect(big.platforms.map((p) => p.slug)).toEqual(["win", "ps4--1"]); // unknown platform ignored
    expect(big.genres.map((g) => g.slug)).toEqual(["shooter", "adventure"]);
    expect(big.tags.map((t) => t.slug)).toEqual(["first-person"]);
    expect(big.developers).toEqual([{ slug: "rockstar-north", name: "Rockstar North" }]);
    expect(big.publishers).toEqual([{ slug: "rockstar-games", name: "Rockstar Games" }]);
    expect(all[2]!.firstReleasedOn).toBeNull(); // implausible dates are dropped
  });

  it("ranks notable games first and caps Wikidata popularity below Steam's best", () => {
    expect(popularityFromSitelinks(0)).toBe(0);
    expect(popularityFromSitelinks(1)).toBeLessThan(popularityFromSitelinks(10));
    expect(popularityFromSitelinks(500)).toBe(60);
  });
});

describe("importing Wikidata next to other sources", () => {
  it("adds unknown games, and never overwrites a richer Steam description", async () => {
    // Steam already knows app 10, with art.
    await syncCatalogue(db, new SteamProvider({ appIds: [10], client: fakeSteam([item(10)], []) }));
    const { fetchFn } = fakeWikidata([
      row("Q10", "Game 10", {
        steamId: lit("10"),
        sitelinks: lit(30),
        platforms: ids("Q1406", "Q19610114"),
      }),
      row("Q11", "Brand New Classic", { released: lit("1991-05-01T00:00:00Z"), sitelinks: lit(9) }),
      row("Q12", "Announced Sequel", { released: lit("2031-01-01T00:00:00Z") }),
    ]);
    const result = await syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
    expect(result).toMatchObject({ games: 3, created: 2 });

    const [steamGame] = await db
      .select()
      .from(games)
      .innerJoin(gameExternalIds, eq(gameExternalIds.gameId, games.id))
      .where(eq(gameExternalIds.externalId, "Q10"));
    expect(steamGame!.games.coverUrl).toContain("/steam/apps/10/");
    expect(steamGame!.games.title).toBe("Game 10");
    const titles = (await db.select({ t: games.title }).from(games)).map((r) => r.t).sort();
    expect(titles).toEqual(["Announced Sequel", "Brand New Classic", "Game 10"]);
  });

  it("allocates free slugs in bulk and tolerates duplicates within a page", async () => {
    const { fetchFn } = fakeWikidata([
      row("Q20", "Tetris", { released: lit("1984-06-06T00:00:00Z") }),
      row("Q21", "Tetris", { released: lit("1989-01-01T00:00:00Z") }),
      row("Q22", "Tetris", { released: lit("2006-09-12T00:00:00Z") }),
    ]);
    const provider = new WikidataProvider({ fetch: fetchFn });
    const pages = [];
    for await (const p of provider.fetchGames()) pages.push(p);
    const [page] = pages;
    await storeGames(db, "wikidata", [...page!, page![0]!]); // the same entry twice
    await storeGames(db, "wikidata", page!); // and again: idempotent
    const slugs = (await db.select({ s: games.slug }).from(games)).map((r) => r.s).sort();
    expect(slugs).toEqual(["tetris", "tetris-2", "tetris-3"]);
  });
});

describe("cover art from Steam", () => {
  it("adds art, summary, labels and genre, but keeps titles and platforms", async () => {
    const { fetchFn } = fakeWikidata([
      row("Q30", "Wikidata Title", {
        steamId: lit("30"),
        released: lit("2020-02-02T00:00:00Z"),
        platforms: ids("Q1406", "Q19610114", "Q5014725"),
      }),
      row("Q31", "Not On Steam"),
    ]);
    await syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
    const result = await enrichFromSteam(db, { client: fakeSteam([item(30)], []) });
    expect(result).toEqual({ checked: 1, covered: 1 });

    const [game] = await db.select().from(games).where(eq(games.slug, "wikidata-title"));
    expect(game).toMatchObject({ title: "Wikidata Title", firstReleasedOn: "2020-02-02" });
    expect(game!.coverUrl).toContain("/steam/apps/30/");
    expect(game!.summary).toBe("Rock & roll.");
    expect(game!.primaryGenreId).not.toBeNull();
    const platformSlugs = (
      await db
        .select({ slug: platforms.slug })
        .from(gamePlatforms)
        .innerJoin(platforms, eq(platforms.id, gamePlatforms.platformId))
        .where(eq(gamePlatforms.gameId, game!.id))
    )
      .map((r) => r.slug)
      .sort();
    expect(platformSlugs).toEqual(["ps4--1", "switch", "win"]);

    // Nothing left to do on a second run.
    expect(await enrichFromSteam(db, { client: fakeSteam([item(30)], []) })).toEqual({
      checked: 0,
      covered: 0,
    });
  });

  it("keeps console platforms when Steam discovery later describes the game", async () => {
    const { fetchFn } = fakeWikidata([
      row("Q40", "Game 40", { steamId: lit("40"), platforms: ids("Q1406", "Q19610114") }),
    ]);
    await syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
    await syncCatalogue(db, new SteamProvider({ appIds: [40], client: fakeSteam([item(40)], []) }));
    const rows = await db
      .select({ slug: platforms.slug })
      .from(gamePlatforms)
      .innerJoin(platforms, eq(platforms.id, gamePlatforms.platformId));
    expect(rows.map((r) => r.slug).sort()).toEqual(["mac", "switch", "win"]);
  });
});
