import { follows, playedWith, users } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  blockUser,
  deleteSave,
  exportAccountData,
  follow,
  getSave,
  listFeed,
  listInbox,
  listPlayedTogether,
  listWhoCanBeNamed,
  logSave,
  MAX_PLAYED_WITH,
  requireEmailVerification,
  summarizeUnread,
  takeNameOff,
  updateSave,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

/** Ana, two people who follow Ana, one who doesn't, and a game to play together. */
async function anaAndFriends() {
  const [ana, luis, bea, stranger] = await Promise.all(
    ["Ana", "Luis", "Bea", "Stranger"].map((name) =>
      insertUser(db, { name, handle: name.toLowerCase() }),
    ),
  );
  if (!ana || !luis || !bea || !stranger) throw new Error("Four people expected");
  await follow(db, luis.id, ana.id, { notify: false });
  await follow(db, bea.id, ana.id, { notify: false });
  const game = await insertGame(db, { title: "It Takes Two", slug: "it-takes-two" });
  return { ana, luis, bea, stranger, game };
}

const inbox = (userId: string) => listInbox(db, userId, { community: true });
const names = async (saveId: string, viewerId?: string) =>
  (await getSave(db, saveId, { viewerId }))?.playedWith.map(({ name }) => name);

describe("who a save was played with", () => {
  it("names people who follow the player, and tells each once", async () => {
    const { ana, luis, bea, stranger, game } = await anaAndFriends();
    expect((await listWhoCanBeNamed(db, ana.id, game.id)).map(({ name }) => name)).toEqual([
      "Bea",
      "Luis",
    ]);
    expect(await listWhoCanBeNamed(db, luis.id, game.id)).toEqual([]);

    const save = await logSave(db, ana.id, {
      gameId: game.id,
      playedWith: [luis.id, stranger.id, luis.id, ana.id],
    });
    expect(await names(save.id)).toEqual(["Luis"]);
    expect(await inbox(stranger.id)).toEqual([]);
    expect(await inbox(ana.id)).toEqual([]);
    expect(await inbox(luis.id)).toMatchObject([
      {
        kind: "played_with",
        saveId: save.id,
        read: false,
        actor: { handle: "ana" },
        game: { title: "It Takes Two", slug: "it-takes-two" },
      },
    ]);
    const news = await summarizeUnread(db, luis.id, { since: new Date(0), community: true });
    expect(news).toMatchObject({ playedWith: 1 });

    // Editing something else leaves them; adding someone tells only them.
    await updateSave(db, ana.id, save.id, { rating: 9 });
    expect(await names(save.id)).toEqual(["Luis"]);
    await updateSave(db, ana.id, save.id, { playedWith: [luis.id, bea.id] });
    expect(await names(save.id)).toEqual(["Bea", "Luis"]);
    expect(await inbox(luis.id)).toHaveLength(1);
    expect(await inbox(bea.id)).toHaveLength(1);

    // A name taken out takes its news back.
    await updateSave(db, ana.id, save.id, { playedWith: [bea.id] });
    expect(await names(save.id)).toEqual(["Bea"]);
    expect(await inbox(luis.id)).toEqual([]);
    // And so does deleting the save.
    await deleteSave(db, ana.id, save.id);
    expect(await inbox(bea.id)).toEqual([]);
  });

  it("keeps the people already named when they stop following", async () => {
    const { ana, luis, bea, game } = await anaAndFriends();
    const save = await logSave(db, ana.id, { gameId: game.id, playedWith: [luis.id] });
    await db.delete(follows).where(eq(follows.followerId, luis.id));
    await updateSave(db, ana.id, save.id, { playedWith: [luis.id, bea.id] });
    expect(await names(save.id)).toEqual(["Bea", "Luis"]);
    // Taken out, they can't be named again.
    await updateSave(db, ana.id, save.id, { playedWith: [bea.id] });
    await updateSave(db, ana.id, save.id, { playedWith: [luis.id, bea.id] });
    expect(await names(save.id)).toEqual(["Bea"]);
  });

  it("can be answered in kind, by someone nobody follows", async () => {
    const { ana, luis, game } = await anaAndFriends();
    const other = await insertGame(db, { title: "Another" });
    await logSave(db, ana.id, { gameId: game.id, playedWith: [luis.id] });
    // Ana doesn't follow Luis, but said they played this one together.
    expect((await listWhoCanBeNamed(db, luis.id, game.id)).map(({ name }) => name)).toEqual([
      "Ana",
    ]);
    expect(await listWhoCanBeNamed(db, luis.id, other.id)).toEqual([]);
    const back = await logSave(db, luis.id, { gameId: game.id, playedWith: [ana.id] });
    expect(await names(back.id)).toEqual(["Ana"]);
    expect(await inbox(ana.id)).toMatchObject([{ kind: "played_with", saveId: back.id }]);
  });

  it("lets someone take their name off for good", async () => {
    const { ana, luis, bea, game } = await anaAndFriends();
    const save = await logSave(db, ana.id, { gameId: game.id, playedWith: [luis.id, bea.id] });
    await takeNameOff(db, luis.id, save.id);
    expect(await names(save.id)).toEqual(["Bea"]);
    expect(await inbox(luis.id)).toEqual([]);
    // Not even by naming them again, and without a word about it.
    await updateSave(db, ana.id, save.id, { playedWith: [luis.id, bea.id] });
    await updateSave(db, ana.id, save.id, { playedWith: [bea.id] });
    await updateSave(db, ana.id, save.id, { playedWith: [luis.id, bea.id] });
    expect(await names(save.id)).toEqual(["Bea"]);
    expect(await inbox(luis.id)).toEqual([]);
    // Someone who isn't named has nothing to take off.
    await expect(takeNameOff(db, luis.id, save.id)).rejects.toThrow();
    await expect(takeNameOff(db, ana.id, save.id)).rejects.toThrow();
    // It was about that save: they can still play others together. (With others, it's another play,
    // however soon.)
    const again = await logSave(db, ana.id, { gameId: game.id, playedWith: [luis.id] });
    expect(await names(again.id)).toEqual(["Luis"]);
  });

  it("goes both ways with a block, and stays gone", async () => {
    const { ana, luis, bea, game } = await anaAndFriends();
    await follow(db, ana.id, luis.id, { notify: false });
    const hers = await logSave(db, ana.id, { gameId: game.id, playedWith: [luis.id, bea.id] });
    const his = await logSave(db, luis.id, { gameId: game.id, playedWith: [ana.id] });
    await blockUser(db, luis.id, ana.id);
    expect(await names(hers.id)).toEqual(["Bea"]);
    expect(await names(his.id)).toEqual([]);
    expect(await inbox(luis.id)).toEqual([]);
    expect(await listWhoCanBeNamed(db, luis.id, game.id)).toEqual([]);
    await updateSave(db, ana.id, hers.id, { playedWith: [luis.id, bea.id] });
    expect(await names(hers.id)).toEqual(["Bea"]);
    // On someone else's save, they don't see each other's name either.
    await follow(db, luis.id, bea.id, { notify: false });
    const third = await logSave(db, bea.id, { gameId: game.id, playedWith: [luis.id, ana.id] });
    expect(await names(third.id)).toEqual(["Ana", "Luis"]);
    expect(await names(third.id, luis.id)).toEqual(["Luis"]);
    expect(await names(third.id, ana.id)).toEqual(["Ana"]);
  });

  it("tells someone about a few games a day, however many get logged", async () => {
    const { ana, luis } = await anaAndFriends();
    const saves = [];
    for (let n = 0; n < 7; n++) {
      const game = await insertGame(db);
      saves.push(await logSave(db, ana.id, { gameId: game.id, playedWith: [luis.id] }));
    }
    expect(await inbox(luis.id)).toHaveLength(5);
    expect(await names(saves[6]?.id ?? "")).toEqual(["Luis"]);
    // Whom they've named the most comes first from then on.
    const next = await insertGame(db);
    expect((await listWhoCanBeNamed(db, ana.id, next.id)).map(({ name }) => name)).toEqual([
      "Luis",
      "Bea",
    ]);
  });

  it("waits for a verified email, like all that others see, but never holds a save back", async () => {
    const { ana, luis, bea, game } = await anaAndFriends();
    const save = await logSave(db, ana.id, { gameId: game.id, playedWith: [luis.id] });
    await requireEmailVerification(db, ana.id);
    await expect(
      updateSave(db, ana.id, save.id, { playedWith: [luis.id, bea.id] }),
    ).rejects.toThrow();
    await updateSave(db, ana.id, save.id, { rating: 8, playedWith: [luis.id] });
    expect(await names(save.id)).toEqual(["Luis"]);
  });

  it("has room for a party, not for a crowd", async () => {
    const { ana, game } = await anaAndFriends();
    const crowd = Array.from({ length: MAX_PLAYED_WITH + 1 }, (_, n) => `someone-${n}`);
    await expect(logSave(db, ana.id, { gameId: game.id, playedWith: crowd })).rejects.toThrow();
  });

  it("shows in the feed, in what two players share and in the data they can take", async () => {
    const { ana, luis, bea, game } = await anaAndFriends();
    const older = await insertGame(db, { title: "Overcooked", slug: "overcooked" });
    await follow(db, ana.id, luis.id, { notify: false });
    const first = await logSave(db, ana.id, {
      gameId: game.id,
      finishedOn: "2026-12-20",
      playedWith: [luis.id, bea.id],
    });
    // Both say so of the same game: it's one game.
    await logSave(db, luis.id, { gameId: game.id, playedWith: [ana.id] });
    await logSave(db, luis.id, {
      gameId: older.id,
      finishedOn: "2024-05-01",
      playedWith: [ana.id],
    });
    const feed = await listFeed(db, luis.id);
    expect(feed.map((item) => item.playedWith.map(({ name }) => name))).toEqual([["Bea", "Luis"]]);

    for (const [one, other] of [
      [ana, luis],
      [luis, ana],
    ] as const) {
      const together = await listPlayedTogether(db, one.id, other.id);
      expect(together.map(({ title }) => title)).toEqual(["It Takes Two", "Overcooked"]);
    }
    expect(await listPlayedTogether(db, luis.id, bea.id)).toEqual([]);

    await takeNameOff(db, bea.id, first.id);
    const mine = await exportAccountData(db, ana.id);
    expect(mine.saves.map((save) => save.playedWith)).toEqual([["luis"]]);
    expect(mine.namedInSaves).toMatchObject([
      { by: "luis", game: { slug: "it-takes-two" }, nameTakenOffAt: null },
      { by: "luis", game: { slug: "overcooked" }, nameTakenOffAt: null },
    ]);
    const theirs = await exportAccountData(db, bea.id);
    expect(theirs.namedInSaves).toMatchObject([
      { by: "ana", game: { slug: "it-takes-two" }, nameTakenOffAt: expect.any(Date) },
    ]);
    expect(theirs.notifications).toEqual([]);
  });

  it("lists what two players played together with the latest first", async () => {
    const { ana, luis } = await anaAndFriends();
    // Stored from the oldest to the latest, the other way round from how they're listed.
    for (const year of [2019, 2020, 2021, 2022, 2023]) {
      const game = await insertGame(db, { title: `Game of ${year}`, slug: `game-of-${year}` });
      await logSave(db, ana.id, {
        gameId: game.id,
        finishedOn: `${year}-05-01`,
        playedWith: [luis.id],
      });
    }
    const together = await listPlayedTogether(db, luis.id, ana.id, 4);
    expect(together.map(({ slug }) => slug)).toEqual(
      [2023, 2022, 2021, 2020].map((year) => `game-of-${year}`),
    );
  });

  it("goes with the account", async () => {
    const { ana, luis, game } = await anaAndFriends();
    await logSave(db, ana.id, { gameId: game.id, playedWith: [luis.id] });
    await db.delete(users).where(eq(users.id, luis.id));
    expect(await db.$count(playedWith)).toBe(0);
  });
});
