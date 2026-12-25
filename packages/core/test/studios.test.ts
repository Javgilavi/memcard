import { companies, gameCompanies } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, expect, it } from "vitest";
import {
  countPlayedOfStudio,
  getStudio,
  getUserStats,
  listPlayedAmong,
  listStudioGames,
  logSave,
  type StudioRole,
  searchStudios,
  setStatus,
  summarizePlayed,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

type NewGame = Parameters<typeof insertGame>[1];

/** Credits a studio on some games, made for the occasion. */
async function insertStudio(
  name: string,
  credited: [game: NewGame & { title: string }, ...roles: StudioRole[]][],
) {
  const [studio] = await db
    .insert(companies)
    .values({ name, slug: name.toLowerCase().replaceAll(" ", "-") })
    .returning();
  const games = [];
  for (const [game, ...roles] of credited) {
    const inserted = await insertGame(db, game);
    games.push(inserted);
    await db
      .insert(gameCompanies)
      .values(roles.map((role) => ({ gameId: inserted.id, companyId: studio!.id, role })));
  }
  return { ...studio!, games };
}

const titles = (games: { title: string }[]) => games.map((game) => game.title);

it("lists what a studio made and brought out, cover art or not", async () => {
  const studio = await insertStudio("Moon Works", [
    [{ title: "First", firstReleasedOn: "1994-12-16", popularity: 10 }, "developer", "publisher"],
    [{ title: "Hit", firstReleasedOn: "2011-09-22", popularity: 90 }, "developer"],
    [{ title: "Bare", coverUrl: null, firstReleasedOn: "2002-01-01", popularity: 50 }, "developer"],
    [{ title: "Someone else's", firstReleasedOn: "2015-03-24", popularity: 30 }, "publisher"],
    [{ title: "Announced", firstReleasedOn: "2090-01-01", popularity: 20 }, "developer"],
    [{ title: "Hit: The Expansion", kind: "dlc", popularity: 80 }, "developer"],
  ]);
  await insertStudio("Other", [[{ title: "Not theirs" }, "developer"]]);

  expect(await getStudio(db, "moon-works")).toEqual({
    id: studio.id,
    slug: "moon-works",
    name: "Moon Works",
    games: 5,
    made: 4,
    published: 2,
    // Not the one that isn't out yet.
    from: 1994,
    to: 2015,
  });
  const list = async (options = {}) => titles(await listStudioGames(db, studio.id, options));
  expect(await list()).toEqual(["Hit", "Bare", "Someone else's", "Announced", "First"]);
  expect(await list({ sort: "newest" })).toEqual([
    "Announced",
    "Someone else's",
    "Hit",
    "Bare",
    "First",
  ]);
  expect(await list({ sort: "oldest", limit: 2, offset: 1 })).toEqual(["Bare", "Hit"]);
  expect(await list({ role: "publisher" })).toEqual(["Someone else's", "First"]);
  expect(await getStudio(db, "nobody")).toBeNull();
});

it("has no page for a studio whose games aren't listed", async () => {
  await insertStudio("Only Extras", [[{ title: "A DLC", kind: "dlc" }, "developer"]]);
  expect(await getStudio(db, "only-extras")).toBeNull();
  expect(await searchStudios(db, "only extras")).toEqual([]);
});

it("counts how many of a studio's games a player has played", async () => {
  const [player, other] = await Promise.all([insertUser(db), insertUser(db)]);
  const studio = await insertStudio("Moon Works", [
    [{ title: "Rated" }, "developer", "publisher"],
    [{ title: "Finished" }, "developer"],
    [{ title: "Queued" }, "developer"],
    [{ title: "Untouched" }, "developer"],
    [{ title: "A DLC", kind: "dlc" }, "developer"],
  ]);
  const [rated, finished, queued, untouched, dlc] = studio.games.map((game) => game.id) as [
    string,
    string,
    string,
    string,
    string,
  ];
  // Two playthroughs of one game are one game, by its last rating.
  await logSave(db, player.id, { gameId: rated, finishedOn: "2024-01-01", rating: 10 });
  await logSave(db, player.id, { gameId: rated, finishedOn: "2025-01-01", rating: 7 });
  await setStatus(db, player.id, finished, "finished");
  await setStatus(db, player.id, queued, "queued");
  await logSave(db, player.id, { gameId: dlc, rating: 1 });
  await logSave(db, other.id, { gameId: untouched, rating: 2 });

  expect(await countPlayedOfStudio(db, player.id, studio.id)).toEqual({ played: 2, average: 7 });
  expect(await countPlayedOfStudio(db, player.id, studio.id, "publisher")).toEqual({
    played: 1,
    average: 7,
  });
  expect(await countPlayedOfStudio(db, (await insertUser(db)).id, studio.id)).toEqual({
    played: 0,
    average: null,
  });
  const played = await listPlayedAmong(db, player.id, [rated, finished, queued, untouched]);
  expect(played).toEqual(
    new Map([
      [rated, 7],
      [finished, null],
    ]),
  );
  expect(summarizePlayed(played)).toEqual({ played: 2, average: 7 });
  expect(summarizePlayed(new Map())).toEqual({ played: 0, average: null });
  expect(await listPlayedAmong(db, player.id, [])).toEqual(new Map());
});

it("finds studios by any word of their name, spaces aside", async () => {
  await insertStudio("FromSoftware", [
    [{ title: "A" }, "developer"],
    [{ title: "B" }, "developer", "publisher"],
  ]);
  await insertStudio("id Software", [[{ title: "C" }, "developer"]]);
  await insertStudio("From", [[{ title: "D" }, "developer"]]);
  const found = async (query: string) =>
    (await searchStudios(db, query)).map((studio) => [studio.name, studio.games]);
  expect(await found("From Software")).toEqual([["FromSoftware", 2]]);
  expect(await found("fromsoftware")).toEqual([["FromSoftware", 2]]);
  // The exact name first, then by how many games they have.
  expect(await found("from")).toEqual([
    ["From", 1],
    ["FromSoftware", 2],
  ]);
  expect(await found("software")).toEqual([["id Software", 1]]);
  expect(await found("%")).toEqual([]);
  expect(await found("a_b%")).toEqual([]);
});

it("shows in a player's stats the studios they've played most", async () => {
  const player = await insertUser(db);
  const studio = await insertStudio("Moon Works", [
    [{ title: "One" }, "developer"],
    [{ title: "Two" }, "developer"],
    [{ title: "Three" }, "publisher"],
  ]);
  const once = await insertStudio("Once", [[{ title: "Four" }, "developer"]]);
  for (const game of [...studio.games, ...once.games])
    await setStatus(db, player.id, game.id, "finished");
  await logSave(db, player.id, { gameId: studio.games[0]!.id, rating: 8 });
  expect((await getUserStats(db, player.id)).byStudio).toEqual([
    { slug: "moon-works", name: "Moon Works", games: 2 },
  ]);
});
