import { gameSeries, series } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  countPlayedOfSeries,
  getSeries,
  listRestOfSeries,
  listSeriesGames,
  listSeriesOf,
  listSeriesToCome,
  listTopSeries,
  logSave,
  searchSeries,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const TODAY = "2026-12-25";
type NewGame = Parameters<typeof insertGame>[1] & { title: string };

const insertGames = (games: NewGame[]) => Promise.all(games.map((game) => insertGame(db, game)));

async function insertSeries(name: string, games: { id: string }[]) {
  const [made] = await db
    .insert(series)
    .values({ name, slug: name.toLowerCase().replaceAll(" ", "-") })
    .returning();
  await db.insert(gameSeries).values(games.map(({ id }) => ({ gameId: id, seriesId: made!.id })));
  return made!;
}

const titles = (games: { title: string }[]) => games.map((game) => game.title);

describe("a series", () => {
  const some: NewGame[] = [
    { title: "Third", firstReleasedOn: "2016-03-24", popularity: 90 },
    { title: "First", firstReleasedOn: "2011-09-22", popularity: 95 },
    { title: "Artless", firstReleasedOn: "2014-03-11", coverUrl: null, popularity: 40 },
    { title: "Fourth", firstReleasedOn: "2027-12-31", popularity: 20 },
    { title: "First: The Expansion", firstReleasedOn: "2012-08-24", kind: "dlc", popularity: 80 },
  ];

  it("has its games in the order they came out, cover art or not", async () => {
    const souls = await insertSeries("Dark Souls", await insertGames(some));
    expect(await getSeries(db, "dark-souls")).toEqual({
      id: souls.id,
      slug: "dark-souls",
      name: "Dark Souls",
      // Its expansion is part of a game.
      games: 4,
      out: 3,
      // Not the one that isn't out yet.
      from: 2011,
      to: 2016,
    });
    expect(titles(await listSeriesGames(db, souls.id))).toEqual([
      "First",
      "Artless",
      "Third",
      "Fourth",
    ]);
    expect(titles(await listSeriesGames(db, souls.id, { sort: "popular", limit: 2 }))).toEqual([
      "First",
      "Third",
    ]);
    expect(titles(await listSeriesGames(db, souls.id, { limit: 2, offset: 2 }))).toEqual([
      "Third",
      "Fourth",
    ]);
  });

  it("needs two games to be one", async () => {
    const [game, extra] = await insertGames([
      { title: "Alone" },
      { title: "Alone: The Expansion", kind: "dlc" },
    ]);
    await insertSeries("Alone Series", [game!, extra!]);
    expect(await getSeries(db, "alone-series")).toBeNull();
    expect(await getSeries(db, "nothing")).toBeNull();
    expect(await listSeriesOf(db, game!.id)).toEqual([]);
    expect(await searchSeries(db, "alone")).toEqual([]);
  });

  it("shows the rest of it on each game's page: the best known, in the order they came out", async () => {
    const games = await insertGames(some);
    const souls = await insertSeries("Dark Souls", games);
    const [third, first] = games;
    const rest = async (gameId: string, limit?: number) =>
      titles(await listRestOfSeries(db, souls.id, gameId, limit));
    expect(await rest(third!.id)).toEqual(["First", "Artless", "Fourth"]);
    expect(await rest(first!.id, 2)).toEqual(["Artless", "Third"]);
  });

  it("says what's next, soonest first and then those with only a year", async () => {
    const games = await insertGames([
      { title: "Out", firstReleasedOn: "2020-05-01" },
      { title: "Some day in 2027", firstReleasedOn: "2027-12-31" },
      { title: "In March", firstReleasedOn: "2027-03-05" },
      { title: "In January", firstReleasedOn: "2027-01-20", coverUrl: null },
      { title: "Wasn't out in 2026 after all", firstReleasedOn: "2026-12-31" },
      { title: "Who knows", firstReleasedOn: null },
    ]);
    const { id } = await insertSeries("Long Awaited", games);
    expect(titles(await listSeriesToCome(db, id, TODAY))).toEqual([
      "In January",
      "In March",
      "Some day in 2027",
    ]);
    expect(titles(await listSeriesToCome(db, id, TODAY, 1))).toEqual(["In January"]);
  });
});

it("lists the series of a game, the one with fewest games first", async () => {
  const games = await insertGames(
    ["Odyssey", "Galaxy", "Kart", "Party"].map((title) => ({ title })),
  );
  const [odyssey, galaxy, kart] = games;
  await insertSeries("Mario", games);
  await insertSeries("Super Mario", [odyssey!, galaxy!]);
  await insertSeries("Mario Kart", [kart!]);
  const of = async (gameId: string) =>
    (await listSeriesOf(db, gameId)).map((found) => `${found.name} ${found.games}`);
  expect(await of(odyssey!.id)).toEqual(["Super Mario 2", "Mario 4"]);
  expect(await of(kart!.id)).toEqual(["Mario 4"]);
});

it("finds series by any word of their name", async () => {
  const games = await insertGames(["One", "Two", "Three"].map((title) => ({ title })));
  await insertSeries("The Legend of Zelda", games);
  await insertSeries("Dark Souls", games.slice(1));
  await insertSeries("Souls", games);
  const find = async (query: string) => (await searchSeries(db, query)).map((found) => found.name);
  expect(await find("zelda")).toEqual(["The Legend of Zelda"]);
  expect(await find("Souls")).toEqual(["Souls", "Dark Souls"]);
  expect(await find("darksouls")).toEqual(["Dark Souls"]);
  expect((await searchSeries(db, "zelda"))[0]).toEqual({
    slug: "the-legend-of-zelda",
    name: "The Legend of Zelda",
    games: 3,
  });
  expect(await find("s")).toEqual([]);
  expect(await find("%_'")).toEqual([]);
});

describe("what a player has played", () => {
  it("is counted for each series", async () => {
    const [player, other] = await Promise.all([insertUser(db), insertUser(db)]);
    const games = await insertGames(["One", "Two", "Three", "Four"].map((title) => ({ title })));
    const [one, two, three, four] = games;
    const { id } = await insertSeries("Numbers", games);
    await logSave(db, player.id, { gameId: one!.id, rating: 9 });
    await setStatus(db, player.id, two!.id, "finished");
    await setStatus(db, player.id, three!.id, "wishlist");
    await logSave(db, other.id, { gameId: four!.id, rating: 2 });
    expect(await countPlayedOfSeries(db, player.id, id)).toEqual({ played: 2, average: 9 });
    expect(await countPlayedOfSeries(db, other.id, id)).toEqual({ played: 1, average: 2 });
  });

  it("makes a list of the series they play most, each game's closest series only", async () => {
    const player = await insertUser(db);
    const games = await insertGames(
      ["Odyssey", "Galaxy", "Kart", "Souls", "Souls II", "Lone"].map((title) => ({ title })),
    );
    const [odyssey, galaxy, , souls, souls2, lone] = games;
    await insertSeries("Mario", games.slice(0, 3));
    await insertSeries("Super Mario", games.slice(0, 2));
    await insertSeries("Dark Souls", [souls!, souls2!]);
    await insertSeries("Lonely", [lone!, galaxy!]);
    for (const game of [odyssey, galaxy, lone]) await logSave(db, player.id, { gameId: game!.id });
    // Super Mario's two are all they've played of Mario too: one line for both.
    expect(await listTopSeries(db, player.id)).toEqual([
      { slug: "lonely", name: "Lonely", played: 2, games: 2 },
      { slug: "super-mario", name: "Super Mario", played: 2, games: 2 },
    ]);
    // One of the others makes it a different one, and one game alone isn't a series they play.
    await logSave(db, player.id, { gameId: games[2]!.id });
    await logSave(db, player.id, { gameId: souls!.id });
    expect((await listTopSeries(db, player.id)).map(({ name, played }) => [name, played])).toEqual([
      ["Mario", 3],
      ["Lonely", 2],
      ["Super Mario", 2],
    ]);
    expect(await listTopSeries(db, player.id, 1)).toHaveLength(1);
  });
});
