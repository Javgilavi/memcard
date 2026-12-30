import {
  gameExternalIds,
  gameGenres,
  gameLinks,
  gamePlatforms,
  games,
  gameTags,
  genres,
  platforms,
  tags,
} from "@memcard/db/schema";
import { createTestDb, resetDb } from "@memcard/db/testing";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  type CatalogueGame,
  EXTRA_GENRE_NAMES,
  enrichFromSteam,
  GENRE_NAMES,
  popularityFromSitelinks,
  runSparql,
  SteamProvider,
  storeGames,
  syncCatalogue,
  tagRef,
  WIKIDATA_GENRES,
  WikidataProvider,
} from "../src/index.ts";
import { fakeSteam, item } from "./steam-fixtures.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const WD = "http://www.wikidata.org/entity/";
const lit = (value: string | number) => ({ value: String(value) });
const ids = (...qids: string[]) => lit(qids.map((q) => WD + q).join("|"));

/** A game's labels and genres, by slug. */
async function labelsOf(slug: string) {
  const [labels, kinds] = await Promise.all([
    db
      .select({ slug: tags.slug })
      .from(gameTags)
      .innerJoin(tags, eq(tags.id, gameTags.tagId))
      .innerJoin(games, eq(games.id, gameTags.gameId))
      .where(eq(games.slug, slug)),
    db
      .select({ slug: genres.slug })
      .from(gameGenres)
      .innerJoin(genres, eq(genres.id, gameGenres.genreId))
      .innerJoin(games, eq(games.id, gameGenres.gameId))
      .where(eq(games.slug, slug)),
  ]);
  return {
    labels: labels.map((label) => label.slug).sort(),
    genres: kinds.map((genre) => genre.slug).sort(),
  };
}

/** What is known of a game: `fakeWikidata` answers each question with its part. */
function row(qid: string, title: string, extra: Record<string, { value: string }> = {}) {
  return { g: lit(WD + qid), title: lit(title), sitelinks: lit(0), ...extra };
}

const FACTS = ["released", "steamId", "platforms", "genres", "developers", "publishers"];

/** A fake SPARQL endpoint: the games, one fact about all of them at a time, and the companies. */
function fakeWikidata(rows: ReturnType<typeof row>[], companies: [string, string][] = []) {
  let queries = 0;
  const fetchFn = (async (_url: string, init?: RequestInit) => {
    queries++;
    const query = new URLSearchParams(String(init?.body)).get("query") ?? "";
    const fact = FACTS.find((name) => query.includes(` AS ?${name})`));
    const bindings = query.includes("?c ")
      ? companies.map(([q, label]) => ({ c: lit(WD + q), label: lit(label) }))
      : rows.flatMap((all: Record<string, unknown>) =>
          fact
            ? all[fact]
              ? [{ g: all.g, [fact]: all[fact] }]
              : []
            : [{ g: all.g, title: all.title, sitelinks: all.sitelinks }],
        );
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
      primaryGenre: "adventure", // story genres outrank "shooter" (GTA V, Resident Evil)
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

  it("keeps Shooter for pure shooters and maps kart racing, battle royale and MOBA", async () => {
    const { fetchFn } = fakeWikidata([
      row("Q90", "Pure Shooter", { genres: ids("Q185029") }),
      row("Q91", "Kart Game", { genres: ids("Q18759108") }),
      row("Q92", "Royale", { genres: ids("Q30607131") }),
      row("Q93", "Arena", { genres: ids("Q1189206", "Q472055") }),
    ]);
    const found: CatalogueGame[] = [];
    for await (const page of new WikidataProvider({ fetch: fetchFn }).fetchGames())
      found.push(...page);
    const by = (title: string) => found.find((g) => g.title === title);
    expect(by("Pure Shooter")?.primaryGenre).toBe("shooter");
    expect(by("Kart Game")?.primaryGenre).toBe("racing");
    expect(by("Royale")?.tags.map((t) => t.slug)).toContain("battle-royale");
    expect(by("Arena")?.primaryGenre).toBe("moba");
  });

  it("asks again when the answer stops half-way or it's asking too much, and gives up in the end", async () => {
    const { fetchFn } = fakeWikidata([
      row("Q1", "Half-Life", { genres: ids("Q185029"), platforms: ids("Q1406") }),
    ]);
    const waits: number[] = [];
    const sleep = async (ms: number) => void waits.push(ms);
    const trouble = [
      // What QLever does when it runs out of time while it's answering.
      new Response('{"results":{"bindings":[{"g":{"type":"uri","val\n!!!!>># Out of time', {}),
      new Response("Used up its budget", { status: 429, headers: { "retry-after": "20" } }),
      new Response("Down", { status: 503 }),
    ];
    const provider = new WikidataProvider({
      sleep,
      fetch: (async (...asked: Parameters<typeof fetch>) =>
        trouble.shift() ?? fetchFn(...asked)) as typeof fetch,
    });
    const found = [];
    for await (const page of provider.fetchGames()) found.push(...page);
    expect(found.map(({ title, platforms }) => [title, platforms.map((p) => p.slug)])).toEqual([
      ["Half-Life", ["win"]],
    ]);
    expect(waits).toEqual([60_000, 20_000, 60_000]);

    // A question it doesn't understand won't get better.
    const asked = (answer: () => Response) => {
      let times = 0;
      const ask = runSparql("https://sparql.example", "SELECT", {
        sleep,
        fetch: (async () => {
          times++;
          return answer();
        }) as typeof fetch,
      });
      return ask.then(
        () => "",
        (error: Error) => `${times} ${error.message}`,
      );
    };
    expect(await asked(() => new Response("No such prefix", { status: 400 }))).toBe(
      "1 Wikidata query failed (400: No such prefix)",
    );
    const half = `{"results":${"x".repeat(5000)}\n!!!!>># Out of time`;
    const message = await asked(() => new Response(half));
    expect(message).toMatch(
      /^5 Wikidata query failed \(the answer stopped half-way: .*Out of time\)$/s,
    );
    expect(message.length).toBeLessThan(500);
  });

  it("stores nothing when one of the answers comes back empty", async () => {
    const everything = { released: lit("2020-01-01T00:00:00Z"), steamId: lit("1") };
    const all = Array.from({ length: 1000 }, (_, i) => row(`Q${i + 1}`, `Game ${i}`, everything));
    const provider = new WikidataProvider({ fetch: fakeWikidata(all).fetchFn });
    await expect(syncCatalogue(db, provider)).rejects.toThrow("no game has any platforms");
    expect(await db.$count(games)).toBe(0);
  });

  it("says which genres it doesn't know, when a game has no other", async () => {
    const { fetchFn } = fakeWikidata(
      [
        row("Q100", "Jumping in 3D", { genres: ids("Q900001") }),
        row("Q101", "More Jumping", { genres: ids("Q900001", "Q900002") }),
        row("Q102", "A Known Puzzle", { genres: ids("Q54767", "Q900003") }),
        row("Q103", "Nobody Knows"),
      ],
      [["Q900001", "3D platformer"]],
    );
    const provider = new WikidataProvider({ fetch: fetchFn });
    for await (const _ of provider.fetchGames());
    expect(await provider.unknownGenres()).toEqual([
      { id: "Q900001", name: "3D platformer", games: 2 },
      { id: "Q900002", name: "(no English name)", games: 1 },
    ]);
    // Counted again each time, not on top of the last one.
    for await (const _ of provider.fetchGames());
    expect((await provider.unknownGenres(1)).map((genre) => genre.games)).toEqual([2]);
  });

  it("only maps genres onto genres and labels that exist", () => {
    const names = { ...GENRE_NAMES, ...EXTRA_GENRE_NAMES };
    for (const [id, { genre, tags: labels = [] }] of Object.entries(WIKIDATA_GENRES)) {
      expect(genre || labels.length > 0, id).toBeTruthy();
      if (genre) expect(names, id).toHaveProperty(genre);
      for (const label of labels) expect(tagRef(label), `${id}: ${label}`).not.toBeNull();
    }
  });

  it("ranks notable games first and caps Wikidata popularity below Steam's best", () => {
    expect(popularityFromSitelinks(0)).toBe(0);
    expect(popularityFromSitelinks(1)).toBeLessThan(popularityFromSitelinks(10));
    expect(popularityFromSitelinks(500)).toBe(60);
    // From here on, games are listed without a cover too (`presentable` in core/games.ts).
    expect(popularityFromSitelinks(15)).toBe(36);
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

/** As if a week had gone by since Steam was asked about every game. */
const aWeekLater = () =>
  db.update(gameLinks).set({ askedAt: sql`${gameLinks.askedAt} - interval '7 days'` });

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
    expect(result).toEqual({ checked: 1, filled: 1, removed: 0 });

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
      filled: 0,
      removed: 0,
    });
  });

  it("keeps the labels and genres Steam gave when Wikidata comes round again", async () => {
    // Every Sunday, for months: 120,000 games lost what Steam had said about them.
    const wikidata = (genres: string, title = "Game 33") => {
      const { fetchFn } = fakeWikidata([
        row("Q33", title, { steamId: lit("33"), genres: ids(genres) }),
        row("Q34", "Only In Wikidata", { genres: ids(genres) }),
      ]);
      return syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
    };
    await wikidata("Q860750"); // racing
    await enrichFromSteam(db, { client: fakeSteam([item(33)], []) });
    const before = await labelsOf("game-33");
    expect(before.labels).toEqual(expect.arrayContaining(["open-world", "single-player"]));
    expect(before.genres).toEqual(["racing", "role-playing-rpg"]);

    await wikidata("Q860750");
    expect(await labelsOf("game-33")).toEqual(before);
    // What's new in Wikidata still arrives, next to the rest.
    await wikidata("Q1143132"); // roguelike
    expect(await labelsOf("game-33")).toEqual({
      labels: [...before.labels, "roguelike"].sort(),
      genres: before.genres,
    });
    // A game nobody else has described is what Wikidata says today.
    expect(await labelsOf("only-in-wikidata")).toEqual({ labels: ["roguelike"], genres: [] });
  });

  it("asks Steam again about games that lost their labels, and leaves the rest of them alone", async () => {
    const { fetchFn } = fakeWikidata([
      row("Q35", "Game 35", { steamId: lit("35") }),
      row("Q36", "Game 36", { steamId: lit("36"), sitelinks: lit(9) }),
      row("Q37", "Game 37", { steamId: lit("37") }),
    ]);
    await syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
    await syncCatalogue(db, new SteamProvider({ appIds: [38], client: fakeSteam([item(38)], []) }));
    const steam = () => fakeSteam([item(35), item(36), item(37), item(38)], []);
    expect(await enrichFromSteam(db, { client: steam() })).toMatchObject({ checked: 3, filled: 3 });
    const before = await labelsOf("game-36");

    // Two lost what Steam said; one of them, only its genre from Wikidata is left. A game Steam
    // itself describes has the labels it should have, even none.
    const lost = inArray(games.slug, ["game-35", "game-36", "game-38"]);
    const ids = db.select({ id: games.id }).from(games).where(lost);
    await db.delete(gameTags).where(inArray(gameTags.gameId, ids));
    await db.delete(gameGenres).where(inArray(gameGenres.gameId, ids));
    await db
      .update(games)
      .set({ coverUrl: "https://example.com/mine.jpg", summary: "Mine." })
      .where(eq(games.slug, "game-36"));

    // The best known first, as many as asked for.
    await aWeekLater();
    expect(await enrichFromSteam(db, { client: steam(), limit: 1 })).toMatchObject({ filled: 1 });
    expect(await labelsOf("game-36")).toEqual(before);
    expect((await labelsOf("game-35")).labels).toEqual([]);
    const [game] = await db.select().from(games).where(eq(games.slug, "game-36"));
    expect(game).toMatchObject({ coverUrl: "https://example.com/mine.jpg", summary: "Mine." });

    expect(await enrichFromSteam(db, { client: steam() })).toMatchObject({ checked: 1, filled: 1 });
    expect(await labelsOf("game-35")).toEqual(before);
    expect((await labelsOf("game-38")).labels).toEqual([]);
    expect(await enrichFromSteam(db, { client: steam() })).toMatchObject({ checked: 0 });
  });

  it("doesn't ask every day about a game Steam has nothing more to say of", async () => {
    const { fetchFn } = fakeWikidata([
      row("Q38", "Only online", { steamId: lit("39") }),
      row("Q39", "Gone from Steam", { steamId: lit("41") }),
    ]);
    await syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
    // How it's played isn't among what Steam says of the first; the second isn't there any more.
    const steam = () => fakeSteam([item(39, { categories: {} })], []);
    expect(await enrichFromSteam(db, { client: steam() })).toMatchObject({ checked: 2, filled: 1 });
    expect(await enrichFromSteam(db, { client: steam() })).toMatchObject({ checked: 0 });
    // The import that comes round every week doesn't forget when that was.
    await syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
    expect(await enrichFromSteam(db, { client: steam() })).toMatchObject({ checked: 0 });
    await aWeekLater();
    expect(await enrichFromSteam(db, { client: steam() })).toMatchObject({ checked: 2 });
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

describe("catalogue quality", () => {
  it("adds Wikidata's platforms and fills gaps on games a trusted source owns", async () => {
    // Steam owns the game but knows only PC/Mac and has no release date.
    await syncCatalogue(
      db,
      new SteamProvider({ appIds: [50], client: fakeSteam([item(50, { release: {} })], []) }),
    );
    const { fetchFn } = fakeWikidata([
      row("Q50", "Game 50", {
        steamId: lit("50"),
        released: lit("2016-02-26T00:00:00Z"),
        platforms: ids("Q1406", "Q19610114", "Q94"),
      }),
    ]);
    await syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
    const [game] = await db.select().from(games);
    expect(game!.firstReleasedOn).toBe("2016-02-26");
    expect(game!.coverUrl).toContain("/steam/apps/50/"); // Steam's description kept
    const rows = await db
      .select({ slug: platforms.slug })
      .from(gamePlatforms)
      .innerJoin(platforms, eq(platforms.id, gamePlatforms.platformId));
    expect(rows.map((r) => r.slug).sort()).toEqual(["android", "mac", "switch", "win"]);
  });

  it("keeps a release date that says more than the import's, or that Steam moved", async () => {
    const sync = async (released: string) => {
      const { fetchFn } = fakeWikidata([
        row("Q60", "On Steam", { steamId: lit("60"), released: lit(`${released}T00:00:00Z`) }),
        row("Q61", "On a console", { released: lit(`${released}T00:00:00Z`) }),
      ]);
      await syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
      const rows = await db.select({ title: games.title, on: games.firstReleasedOn }).from(games);
      return ["On Steam", "On a console"].map((title) => rows.find((r) => r.title === title)?.on);
    };
    const year = new Date().getUTCFullYear() + 1;
    await sync(`${year}-01-01`);
    await db.update(games).set({ firstReleasedOn: `${year}-03-26` });
    // Only the year, and it's the same one.
    expect(await sync(`${year}-01-01`)).toEqual([`${year}-03-26`, `${year}-03-26`]);
    // A date that has passed: Steam is asked about its games, so its own is newer.
    expect(await sync("2024-05-05")).toEqual([`${year}-03-26`, "2024-05-05"]);
    // Another one to come.
    expect(await sync(`${year}-06-06`)).toEqual([`${year}-06-06`, `${year}-06-06`]);
  });

  it("removes software and adult titles, but never games someone uses or the seed vouches for", async () => {
    // Discovered earlier as if they were games.
    await syncCatalogue(
      db,
      new SteamProvider({
        appIds: [60, 61, 62],
        client: fakeSteam([item(60), item(61), item(62)], []),
      }),
    );
    const { insertUser } = await import("@memcard/db/testing");
    const { libraryEntries, listItems, lists } = await import("@memcard/db/schema");
    const steamGame = async (appId: string) => {
      const [row] = await db
        .select({ id: games.id })
        .from(games)
        .innerJoin(gameExternalIds, eq(gameExternalIds.gameId, games.id))
        .where(eq(gameExternalIds.externalId, appId));
      return row!.id;
    };
    const user = await insertUser(db);
    await db
      .insert(libraryEntries)
      .values({ userId: user.id, gameId: await steamGame("61"), status: "queued" });
    const [list] = await db
      .insert(lists)
      .values({ userId: user.id, title: "Odd ones" })
      .returning();
    await db
      .insert(listItems)
      .values({ listId: list!.id, gameId: await steamGame("62"), position: 1 });

    // Steam now reports all three as software: 60 goes, 61 (queued) and 62 (on a list) stay.
    const software = fakeSteam(
      [item(60, { type: 6 }), item(61, { type: 6 }), item(62, { type: 6 })],
      [],
    );
    const provider = new SteamProvider({ appIds: [60, 61, 62], client: software });
    const result = await syncCatalogue(db, provider);
    expect(provider.unsuitable.steamAppIds.sort()).toEqual([60, 61, 62]);
    expect(result.pruned).toBe(1);
    const left = await db.select({ id: gameExternalIds.externalId }).from(gameExternalIds);
    expect(left.map((r) => r.id).sort()).toEqual(["61", "62"]);

    // Removed games stay removed: Steam can't bring app 60 back.
    await syncCatalogue(db, new SteamProvider({ appIds: [60], client: fakeSteam([item(60)], []) }));
    expect(
      (await db.select({ id: gameExternalIds.externalId }).from(gameExternalIds))
        .map((r) => r.id)
        .sort(),
    ).toEqual(["61", "62"]);
  });

  it("removes stored adult titles from Wikidata, but not games Steam or the seed accepted", async () => {
    // Stored before the title rule existed (written directly, as an older import would have).
    const adult = (
      await (async () => {
        const pages = [];
        for await (const p of new WikidataProvider({
          fetch: fakeWikidata([row("Q71", "Puzzle 71")]).fetchFn,
        }).fetchGames())
          pages.push(...p);
        return pages;
      })()
    )[0]!;
    await storeGames(db, "wikidata", [{ ...adult, title: "Hentai Puzzle" }]);
    // A Steam game whose Wikidata title happens to trip the rule: Steam ranks higher.
    await syncCatalogue(db, new SteamProvider({ appIds: [72], client: fakeSteam([item(72)], []) }));

    const { fetchFn } = fakeWikidata([
      row("Q70", "Space Game"),
      row("Q71", "Hentai Puzzle"),
      row("Q72", "Sex Pistols Racing", { steamId: lit("72") }),
    ]);
    const result = await syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
    expect(result.pruned).toBe(1);
    const titles = (await db.select({ t: games.title }).from(games)).map((r) => r.t).sort();
    expect(titles).toEqual(["Game 72", "Space Game"]);

    // And it isn't re-imported next week.
    await syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
    expect((await db.select().from(games)).length).toBe(2);
  });

  it("doesn't remove games the seed vouches for, and detaches editions of removed games", async () => {
    const { SeedProvider } = await import("../src/index.ts");
    await syncCatalogue(db, new SeedProvider());
    const [hades] = await db.select().from(games).where(eq(games.slug, "hades"));
    const { pruneGames } = await import("../src/index.ts");
    expect(await pruneGames(db, [hades!.id], "steam", "test")).toBe(0);

    const parent = await syncCatalogue(
      db,
      new SteamProvider({ appIds: [90], client: fakeSteam([item(90)], []) }),
    );
    expect(parent.created).toBe(1);
    const [p] = await db
      .select({ id: games.id })
      .from(games)
      .innerJoin(gameExternalIds, eq(gameExternalIds.gameId, games.id))
      .where(eq(gameExternalIds.externalId, "90"));
    await db.update(games).set({ parentGameId: p!.id }).where(eq(games.id, hades!.id));
    expect(await pruneGames(db, [p!.id], "steam", "test")).toBe(1);
    const [after] = await db.select().from(games).where(eq(games.id, hades!.id));
    expect(after!.parentGameId).toBeNull();
  });

  it("only fills gaps: an existing date or summary is never overwritten", async () => {
    await syncCatalogue(db, new SteamProvider({ appIds: [95], client: fakeSteam([item(95)], []) }));
    const [before] = await db.select().from(games);
    const { fetchFn } = fakeWikidata([
      row("Q95", "Game 95", { steamId: lit("95"), released: lit("1999-01-01T00:00:00Z") }),
    ]);
    await syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
    const [after] = await db.select().from(games);
    expect(after!.firstReleasedOn).toBe(before!.firstReleasedOn);
    expect(after!.summary).toBe(before!.summary);
  });

  it("drops software found while adding cover art", async () => {
    const { fetchFn } = fakeWikidata([row("Q80", "Some Tool", { steamId: lit("80") })]);
    await syncCatalogue(db, new WikidataProvider({ fetch: fetchFn }));
    const result = await enrichFromSteam(db, { client: fakeSteam([item(80, { type: 6 })], []) });
    expect(result).toEqual({ checked: 1, filled: 0, removed: 1 });
    expect(await db.select().from(games)).toEqual([]);
  });
});
