import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, expect, it } from "vitest";
import { listGamesRated, listRatingTiers, logSave } from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

it("groups a player's games by rating, from the highest, the best known first", async () => {
  const [user, other] = await Promise.all([insertUser(db), insertUser(db)]);
  const games = await Promise.all(
    ["Known", "Obscure", "Fine", "Bad", "Unrated"].map((title, i) =>
      insertGame(db, { title, popularity: 100 - i }),
    ),
  );
  for (const [i, rating] of [10, 10, 7, 1, null].entries())
    await logSave(db, user.id, { gameId: games[i]!.id, rating: rating ?? undefined });
  await logSave(db, other.id, { gameId: games[2]!.id, rating: 10 });

  const tiers = async (options = {}) =>
    (await listRatingTiers(db, user.id, options)).map((tier) => [
      tier.rating,
      tier.total,
      tier.games.map((game) => game.title),
    ]);
  expect(await tiers()).toEqual([
    [10, 2, ["Known", "Obscure"]],
    [7, 1, ["Fine"]],
    [1, 1, ["Bad"]],
  ]);
  // Only so many of each, and how many there are in all.
  expect((await tiers({ each: 1 }))[0]).toEqual([10, 2, ["Known"]]);

  // Played again and liked less: a game is in one place only, by its last rating.
  await logSave(db, user.id, { gameId: games[0]!.id, rating: 7, isReplay: true });
  expect(await tiers()).toEqual([
    [10, 1, ["Obscure"]],
    [7, 2, ["Known", "Fine"]],
    [1, 1, ["Bad"]],
  ]);

  const rated = async (rating: number, options = {}) =>
    (await listGamesRated(db, user.id, rating, options)).map((game) => game.title);
  expect(await rated(7)).toEqual(["Known", "Fine"]);
  expect(await rated(7, { limit: 1, offset: 1 })).toEqual(["Fine"]);
  expect(await rated(9)).toEqual([]);
});

it("is empty for a player without ratings", async () => {
  const user = await insertUser(db);
  expect(await listRatingTiers(db, user.id)).toEqual([]);
});
