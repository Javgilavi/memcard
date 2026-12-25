import { games, gameTags, playtimeSnapshots, tags } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  blockUser,
  countGamesToPlay,
  findCompanions,
  follow,
  type GameTogether,
  hideSuggestion,
  isWayToPlay,
  listCompanions,
  listGamesTogether,
  listNewToAll,
  logSave,
  MAX_COMPANIONS,
  rateGame,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

/** A game with these labels. */
async function addGame(title: string, labels = ["co-op"], popularity = 0) {
  const game = await insertGame(db, { title, popularity });
  for (const slug of labels) {
    const [tag] = await db
      .insert(tags)
      .values({ slug, name: slug, category: "players" })
      .onConflictDoUpdate({ target: tags.slug, set: { name: slug } })
      .returning();
    await db.insert(gameTags).values({ gameId: game.id, tagId: tag!.id });
  }
  return game;
}

const titles = (list: GameTogether[]) => list.map(({ game }) => game.title);

describe("listGamesTogether", () => {
  it("finds what everyone has and what only one is missing", async () => {
    const [ana, luis, eva] = await Promise.all([insertUser(db), insertUser(db), insertUser(db)]);
    const [all, two, one, alone] = [
      await addGame("Everyone's", ["co-op", "online-multiplayer", "fantasy"]),
      await addGame("Two Have It", ["pvp"]),
      await addGame("One Has It"),
      await addGame("For One Player", ["single-player"]),
    ];
    for (const user of [ana, luis, eva]) {
      await setStatus(db, user.id, all.id, "finished");
      await setStatus(db, user.id, alone.id, "finished");
    }
    // Logged and with no status: they have it all the same.
    await logSave(db, ana.id, { gameId: two.id, rating: 9 });
    await setStatus(db, ana.id, two.id, null);
    await setStatus(db, luis.id, two.id, "queued");
    // Wanting it isn't having it.
    await setStatus(db, eva.id, two.id, "wishlist");
    await setStatus(db, luis.id, one.id, "playing");

    const { all: everyone, almost } = await listGamesTogether(db, [ana.id, luis.id, eva.id]);
    expect(titles(everyone)).toEqual(["Everyone's"]);
    expect(everyone[0]).toMatchObject({ ways: ["co-op", "online-multiplayer"], missing: null });
    expect(titles(almost)).toEqual(["Two Have It"]);
    expect(almost[0]).toMatchObject({ ways: ["pvp"], missing: eva.id });
    expect(Object.fromEntries(almost[0]!.players)).toEqual({
      [ana.id]: { status: null, rating: 9 },
      [luis.id]: { status: "queued", rating: null },
      [eva.id]: { status: "wishlist", rating: null },
    });

    // Between two, what only one of them has.
    const pair = await listGamesTogether(db, [ana.id, luis.id]);
    expect(titles(pair.all).sort()).toEqual(["Everyone's", "Two Have It"]);
    expect(pair.almost.map(({ game, missing }) => [game.title, missing])).toEqual([
      ["One Has It", ana.id],
    ]);
    // One player's games to play with others, for whoever they send their link to.
    const own = await listGamesTogether(db, [eva.id, eva.id]);
    expect(titles(own.all)).toEqual(["Everyone's"]);
    expect(await listGamesTogether(db, [])).toEqual({ all: [], almost: [] });
    expect(await countGamesToPlay(db, [ana.id, luis.id, eva.id, "nobody"])).toEqual(
      new Map([
        [ana.id, 2],
        [luis.id, 3],
        [eva.id, 1],
        ["nobody", 0],
      ]),
    );
  });

  it("starts with what they're playing or still want to, and ends with what someone gave up on", async () => {
    const [ana, luis] = await Promise.all([insertUser(db), insertUser(db)]);
    const known = await addGame("Best Known", ["co-op"], 90);
    const loved = await addGame("Loved");
    const playing = await addGame("Playing");
    const dropped = await addGame("Dropped", ["co-op"], 99);
    for (const user of [ana, luis])
      for (const game of [known, loved, playing, dropped])
        await setStatus(db, user.id, game.id, "finished");
    await rateGame(db, ana.id, known.id, 6);
    await rateGame(db, ana.id, loved.id, 10);
    await setStatus(db, luis.id, playing.id, "playing");
    await setStatus(db, luis.id, dropped.id, "dropped");

    const order = ["Playing", "Loved", "Best Known", "Dropped"];
    const { all } = await listGamesTogether(db, [ana.id, luis.id]);
    expect(titles(all)).toEqual(order);
    expect(titles((await listGamesTogether(db, [ana.id, luis.id], { limit: 2 })).all)).toEqual(
      order.slice(0, 2),
    );
  });

  it("goes by the way they want to play, and leaves out what isn't a game of its own", async () => {
    const [ana, luis] = await Promise.all([insertUser(db), insertUser(db)]);
    const couch = await addGame("Couch", ["co-op", "split-screen"]);
    const online = await addGame("Online", ["co-op", "online-multiplayer"]);
    const pack = await addGame("Extra Levels", ["co-op"]);
    await db.update(games).set({ kind: "dlc" }).where(eq(games.id, pack.id));
    for (const user of [ana, luis])
      for (const game of [couch, online, pack]) await setStatus(db, user.id, game.id, "queued");

    const by = async (way?: "co-op" | "split-screen" | "pvp") =>
      titles((await listGamesTogether(db, [ana.id, luis.id], { way })).all).sort();
    expect(await by()).toEqual(["Couch", "Online"]);
    expect(await by("co-op")).toEqual(["Couch", "Online"]);
    expect(await by("split-screen")).toEqual(["Couch"]);
    expect(await by("pvp")).toEqual([]);
    expect([isWayToPlay("pvp"), isWayToPlay("single-player"), isWayToPlay(undefined)]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("doesn't tell what someone only owns on Steam", async () => {
    const [ana, luis] = await Promise.all([insertUser(db), insertUser(db)]);
    const game = await addGame("Bought And Never Played");
    await setStatus(db, ana.id, game.id, "queued");
    await db.insert(playtimeSnapshots).values({
      userId: luis.id,
      provider: "steam",
      externalGameId: "1",
      gameId: game.id,
      minutesTotal: 0,
    });
    const { all, almost } = await listGamesTogether(db, [ana.id, luis.id]);
    expect(all).toEqual([]);
    expect(almost[0]!.players.has(luis.id)).toBe(false);
  });
});

describe("listCompanions", () => {
  it("lists who a player follows, the ones to play the most games with first", async () => {
    const me = await insertUser(db, { name: "Me" });
    const [zoe, bea, carl, blocked, stranger] = await Promise.all(
      ["Zoe", "Bea", "Carl", "Blocked", "Stranger"].map((name) => insertUser(db, { name })),
    );
    for (const user of [zoe!, bea!, carl!, blocked!]) await follow(db, me.id, user.id);
    const both = await addGame("Both");
    const other = await addGame("Other", ["pvp"]);
    const alone = await addGame("Alone", ["single-player"]);
    for (const user of [me, zoe!, stranger!, blocked!])
      for (const game of [both, other, alone]) await setStatus(db, user.id, game.id, "finished");
    await setStatus(db, carl!.id, both.id, "wishlist");
    await blockUser(db, blocked!.id, me.id);

    const companions = await listCompanions(db, me.id);
    expect(companions.map(({ name, games }) => [name, games])).toEqual([
      ["Zoe", 2],
      ["Bea", 0],
      ["Carl", 0],
    ]);
    expect(companions[0]).toEqual({
      id: zoe!.id,
      handle: zoe!.handle,
      name: "Zoe",
      image: null,
      games: 2,
    });
    expect(await listCompanions(db, me.id, { limit: 1 })).toHaveLength(1);
    expect(await listCompanions(db, stranger!.id)).toEqual([]);
  });
});

describe("findCompanions", () => {
  it("finds the players a link names, in its order, without the viewer or whoever blocked them", async () => {
    const [me, ana, luis, blocker] = await Promise.all([
      insertUser(db),
      insertUser(db),
      insertUser(db),
      insertUser(db),
    ]);
    await blockUser(db, blocker.id, me.id);
    const handles = [luis.handle.toUpperCase(), me.handle, "nobody", ana.handle, blocker.handle];
    const found = await findCompanions(db, me.id, [...handles, luis.handle]);
    expect(found.map((person) => person.id)).toEqual([luis.id, ana.id]);
    // For a visitor who was sent the link, everyone in it.
    const visitor = await findCompanions(db, null, handles);
    expect(visitor.map((person) => person.id)).toEqual([luis.id, me.id, ana.id, blocker.id]);
    expect(await findCompanions(db, me.id, [])).toEqual([]);
  });

  it("stops at a full party", async () => {
    const me = await insertUser(db);
    const crowd = await Promise.all(Array.from({ length: 10 }, () => insertUser(db)));
    const handles = [me, ...crowd].map((user) => user.handle);
    expect(await findCompanions(db, me.id, handles)).toHaveLength(MAX_COMPANIONS);
  });
});

describe("listNewToAll", () => {
  it("keeps the games none of them knows, and says nothing about the others' choices", async () => {
    const [me, ana] = await Promise.all([insertUser(db), insertUser(db)]);
    const [mine, hers, fresh, notForMe, notForHer] = [
      await addGame("Mine"),
      await addGame("Hers"),
      await addGame("Fresh"),
      await addGame("Not For Me"),
      await addGame("Not For Her"),
    ];
    await setStatus(db, me.id, mine.id, "wishlist");
    await logSave(db, ana.id, { gameId: hers.id });
    await hideSuggestion(db, me.id, notForMe.id);
    await hideSuggestion(db, ana.id, notForHer.id);
    const ids = [mine, hers, fresh, notForMe, notForHer].map((game) => game.id);
    expect(await listNewToAll(db, me.id, [ana.id], ids)).toEqual(new Set([fresh.id, notForHer.id]));
    expect(await listNewToAll(db, me.id, [ana.id], [])).toEqual(new Set());
  });
});
