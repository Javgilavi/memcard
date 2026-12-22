import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  blockUser,
  follow,
  friendsOnGame,
  friendsPlaying,
  logSave,
  searchPeople,
  setStatus,
  suggestPeople,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

describe("people", () => {
  it("shows what followed people are playing, one card per game", async () => {
    const me = await insertUser(db);
    const ana = await insertUser(db, { name: "Ana" });
    const luis = await insertUser(db, { name: "Luis" });
    const stranger = await insertUser(db);
    const hades = await insertGame(db, { title: "Hades" });
    const celeste = await insertGame(db, { title: "Celeste" });
    await follow(db, me.id, ana.id);
    await follow(db, me.id, luis.id);
    await setStatus(db, ana.id, hades.id, "playing");
    await setStatus(db, luis.id, celeste.id, "finished");
    await setStatus(db, luis.id, hades.id, "playing");
    await setStatus(db, stranger.id, celeste.id, "playing");

    const rows = await friendsPlaying(db, me.id);
    expect(rows.map((row) => row.game.title)).toEqual(["Hades"]);
    expect(rows[0]?.friends.map((f) => f.name)).toEqual(["Luis", "Ana"]);
    expect(await friendsPlaying(db, stranger.id)).toEqual([]);

    // One card asked for: the newest game, with everybody on it.
    await setStatus(db, ana.id, celeste.id, "playing");
    const [one, ...rest] = await friendsPlaying(db, me.id, { limit: 1 });
    expect([one?.game.title, one?.friends.length, rest.length]).toEqual(["Celeste", 1, 0]);
  });

  it("shows how followed people rated a game, best first, and who still plays it", async () => {
    const me = await insertUser(db);
    const ana = await insertUser(db, { name: "Ana" });
    const luis = await insertUser(db, { name: "Luis" });
    const eva = await insertUser(db, { name: "Eva" });
    const blocker = await insertUser(db);
    const other = await insertUser(db, { name: "No game" });
    const stranger = await insertUser(db);
    const hades = await insertGame(db);
    const celeste = await insertGame(db);
    for (const person of [ana, luis, eva, other]) await follow(db, me.id, person.id);
    const reviewed = await logSave(db, ana.id, {
      gameId: hades.id,
      rating: 4,
      review: { body: "Not for me", hasSpoilers: false },
    });
    await logSave(db, ana.id, { gameId: hades.id, rating: 7, isReplay: true });
    await logSave(db, luis.id, { gameId: hades.id, rating: 9 });
    await setStatus(db, eva.id, hades.id, "playing");
    await setStatus(db, other.id, celeste.id, "playing");
    await logSave(db, stranger.id, { gameId: hades.id, rating: 10 });
    await logSave(db, blocker.id, { gameId: hades.id, rating: 10 });
    await blockUser(db, blocker.id, me.id);

    const friends = await friendsOnGame(db, me.id, hades.id);
    expect(friends.map((f) => [f.name, f.rating, f.status, f.reviewSaveId])).toEqual([
      ["Luis", 9, "finished", null],
      ["Ana", 7, "finished", reviewed.id],
      ["Eva", null, "playing", null],
    ]);
  });

  it("finds people by handle or name, never the searcher or someone blocked", async () => {
    const me = await insertUser(db, { handle: "javi" });
    const exact = await insertUser(db, { handle: "zelda", name: "Link" });
    const prefix = await insertUser(db, { handle: "zeldafan", name: "Fan" });
    const byName = await insertUser(db, { handle: "hyrule", name: "Zelda Lover" });
    const blocked = await insertUser(db, { handle: "zelda_bad" });
    await blockUser(db, blocked.id, me.id);
    const game = await insertGame(db, { title: "Ocarina" });
    await setStatus(db, prefix.id, game.id, "playing");
    await follow(db, me.id, byName.id);

    const found = await searchPeople(db, "@ZELDA", { viewerId: me.id });
    expect(found.map((p) => p.id)).toEqual([exact.id, prefix.id, byName.id]);
    expect(found[1]?.playing).toEqual({ title: "Ocarina", slug: game.slug });
    expect(found[2]?.following).toBe(true);
    expect(await searchPeople(db, "javi", { viewerId: me.id })).toEqual([]);
    // "_" is a letter here, not a wildcard.
    expect((await searchPeople(db, "z_l")).length).toBe(0);
    expect(await searchPeople(db, "   ")).toEqual([]);
  });

  it("suggests people who follow you, then friends of friends, then shared games", async () => {
    const me = await insertUser(db);
    const friend = await insertUser(db);
    const fan = await insertUser(db);
    const friendOfFriend = await insertUser(db);
    const sameTaste = await insertUser(db);
    const idle = await insertUser(db);
    const game = await insertGame(db);
    for (const user of [me, friend, fan, friendOfFriend, sameTaste])
      await setStatus(db, user.id, game.id, "queued");
    await follow(db, me.id, friend.id);
    await follow(db, fan.id, me.id);
    await follow(db, friend.id, friendOfFriend.id);
    await follow(db, idle.id, me.id);

    const suggested = await suggestPeople(db, me.id);
    expect(suggested.map((p) => p.id)).toEqual([fan.id, friendOfFriend.id, sameTaste.id]);
    expect(suggested[0]?.followsYou).toBe(true);
    expect(suggested[1]?.mutual).toBe(1);
    expect(suggested[2]?.shared).toBe(1);
  });
});
