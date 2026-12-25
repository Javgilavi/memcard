import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  blockUser,
  compareTastes,
  follow,
  getTasteMatches,
  hideSuggestion,
  listDiary,
  listFeed,
  listFriendMatches,
  listLovedBy,
  listToCompareOn,
  logSave,
  rateGame,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const addGames = (titles: string[]) =>
  Promise.all(titles.map((title) => insertGame(db, { title })));

/** Each game rated from 1 to 10 by a player; null is played and not rated. */
async function rate(userId: string, games: { id: string }[], ratings: (number | null)[]) {
  for (const [i, rating] of ratings.entries())
    await logSave(db, userId, { gameId: games[i]!.id, rating: rating ?? undefined });
}

const titles = (list: { game: { title: string } }[]) => list.map(({ game }) => game.title);

describe("getTasteMatches", () => {
  it("goes from the same ratings (100) to two and a half blocks apart or more (0)", async () => {
    const [me, twin, near, far] = await Promise.all([
      insertUser(db),
      insertUser(db),
      insertUser(db),
      insertUser(db),
    ]);
    const games = await addGames(["One", "Two", "Three", "Four", "Five"]);
    await rate(me.id, games, [10, 9, 8, 7, 10]);
    await rate(twin.id, games, [10, 9, 8, 7, 10]);
    await rate(near.id, games, [9, 8, 9, 8, 9]);
    await rate(far.id, games, [1, 2, 3, 2, 5]);

    const matches = await getTasteMatches(db, me.id, [twin.id, near.id, far.id]);
    expect(matches.get(twin.id)).toEqual({ shared: 5, percent: 100 });
    expect(matches.get(near.id)).toEqual({ shared: 5, percent: 80 });
    expect(matches.get(far.id)).toEqual({ shared: 5, percent: 0 });
  });

  it("doesn't say with few games in common, and goes by the last rating of each", async () => {
    const [me, other, stranger] = await Promise.all([
      insertUser(db),
      insertUser(db),
      insertUser(db),
    ]);
    const games = await addGames(["One", "Two", "Three", "Four", "Five"]);
    await rate(me.id, games, [10, 10, 10, 10]);
    await rate(other.id, games, [1, 10, 10, 10]);
    expect(await getTasteMatches(db, me.id, [other.id, stranger.id])).toEqual(
      new Map([
        [other.id, { shared: 4, percent: null }],
        [stranger.id, { shared: 0, percent: null }],
      ]),
    );

    // Played again, and this time they loved it.
    await logSave(db, other.id, { gameId: games[0]!.id, rating: 10, isReplay: true });
    await rate(me.id, games.slice(4), [6]);
    await rate(other.id, games.slice(4), [6]);
    const matches = await getTasteMatches(db, me.id, [other.id]);
    expect(matches.get(other.id)).toEqual({ shared: 5, percent: 100 });
    expect(await getTasteMatches(db, me.id, [])).toEqual(new Map());
  });
});

describe("compareTastes", () => {
  it("has what both love, what they don't agree on, and what each could play next", async () => {
    const [me, other] = await Promise.all([insertUser(db), insertUser(db)]);
    const games = await addGames(["Both", "Best", "Argue", "Fight", "Fine", "Unrated"]);
    await rate(me.id, games, [8, 10, 9, 10, 6, null]);
    await rate(other.id, games, [9, 10, 5, 2, 7, 9]);
    const [theirs, mine, queued, hidden, meh] = await addGames([
      "Theirs",
      "Mine",
      "Queued",
      "Hidden",
      "Meh",
    ]);
    await rate(other.id, [theirs!, queued!, hidden!, meh!], [9, 10, 10, 6]);
    await rate(me.id, [mine!], [8]);
    await setStatus(db, me.id, queued!.id, "queued");
    await hideSuggestion(db, me.id, hidden!.id);

    const found = await compareTastes(db, me.id, other.id);
    expect(found).toMatchObject({ shared: 5, played: 6 });
    expect(found.bothLove.map((g) => [g.game.title, g.yours, g.theirs])).toEqual([
      ["Best", 10, 10],
      ["Both", 8, 9],
    ]);
    expect(found.disagree.map((g) => [g.game.title, g.yours, g.theirs])).toEqual([
      ["Fight", 10, 2],
      ["Argue", 9, 5],
    ]);
    // Not the one that's waiting in the queue, the one that isn't for me, or the one they liked a bit.
    expect(found.forYou.map((g) => [g.game.title, g.rating])).toEqual([["Theirs", 9]]);
    expect(titles(found.forThem)).toEqual(["Mine"]);
    expect(titles(await listLovedBy(db, me.id, { limit: 3 }))).toHaveLength(3);
    expect((await listLovedBy(db, me.id)).map((g) => g.rating)).toEqual([10, 10, 9, 8, 8]);

    // From the other side it's the same comparison. What I hid is only my business.
    const back = await compareTastes(db, other.id, me.id);
    expect(back.percent).toBe(found.percent);
    expect(titles(back.forYou)).toEqual(["Mine"]);
    expect(titles(back.forThem).sort()).toEqual(["Hidden", "Theirs"]);
  });

  it("is empty between players with nothing in common", async () => {
    const [me, other] = await Promise.all([insertUser(db), insertUser(db)]);
    expect(await compareTastes(db, me.id, other.id)).toEqual({
      shared: 0,
      percent: null,
      played: 0,
      bothLove: [],
      disagree: [],
      forYou: [],
      forThem: [],
    });
  });
});

describe("listToCompareOn", () => {
  it("has what they rated and you didn't: first what you've played, then the best known", async () => {
    const [me, other] = await Promise.all([insertUser(db), insertUser(db)]);
    const [known, obscure, played, status, queued, rated, unrated] = await Promise.all([
      insertGame(db, { title: "Known", popularity: 90 }),
      insertGame(db, { title: "Obscure", popularity: 1 }),
      insertGame(db, { title: "Played", popularity: 2 }),
      insertGame(db, { title: "Finished", popularity: 3 }),
      insertGame(db, { title: "Queued", popularity: 99 }),
      insertGame(db, { title: "Rated", popularity: 98 }),
      insertGame(db, { title: "They only played it", popularity: 97 }),
    ]);
    await rate(other.id, [known, obscure, played, status, queued, rated], [8, 7, 6, 5, 9, 9]);
    await rate(other.id, [unrated], [null]);
    await rate(me.id, [played, rated], [null, 3]);
    await setStatus(db, me.id, status.id, "finished");
    await setStatus(db, me.id, queued.id, "queued");

    const listed = async () => (await listToCompareOn(db, me.id, other.id)).map((g) => g.title);
    expect(await listed()).toEqual(["Finished", "Played", "Known", "Obscure"]);

    // Rating one that wasn't even in the library puts it there, without a day or a mention in feeds.
    await expect(rateGame(db, me.id, known.id, 8)).rejects.toThrow("Game");
    await rateGame(db, me.id, known.id, 8, { played: true });
    expect(await listed()).toEqual(["Finished", "Played", "Obscure"]);
    const diary = await listDiary(db, me.id);
    expect(diary.find((entry) => entry.game.id === known.id)).toMatchObject({
      rating: 8,
      day: null,
    });
    await follow(db, other.id, me.id);
    const feed = await listFeed(db, other.id);
    expect(JSON.stringify(feed)).not.toContain(known.id);

    // Not for one that's waiting to be played, or one that doesn't exist.
    await expect(rateGame(db, me.id, queued.id, 8, { played: true })).rejects.toThrow("Game");
    await expect(
      rateGame(db, me.id, "00000000-0000-4000-8000-000000000000", 8, { played: true }),
    ).rejects.toThrow("Game");
  });
});

describe("listFriendMatches", () => {
  it("has the people you follow, the closest taste first and those it can't tell last", async () => {
    const [me, close, far, few, blocked, stranger] = await Promise.all(
      ["me", "close", "far", "few", "blocked", "stranger"].map((handle) =>
        insertUser(db, { handle }),
      ),
    );
    const games = await addGames(["One", "Two", "Three", "Four", "Five"]);
    await rate(me!.id, games, [10, 9, 8, 7, 6]);
    await rate(close!.id, games, [10, 9, 8, 7, 5]);
    await rate(far!.id, games, [4, 4, 4, 4, 4]);
    await rate(few!.id, games, [10]);
    await rate(blocked!.id, games, [10, 9, 8, 7, 6]);
    await rate(stranger!.id, games, [10, 9, 8, 7, 6]);
    for (const person of [few, far, close, blocked]) await follow(db, me!.id, person!.id);
    await blockUser(db, blocked!.id, me!.id);

    const friends = await listFriendMatches(db, me!.id);
    expect(
      friends.map(({ person, match }) => [person.handle, match.percent, match.shared]),
    ).toEqual([
      ["close", 96, 5],
      ["far", 24, 5],
      ["few", null, 1],
    ]);
  });
});
