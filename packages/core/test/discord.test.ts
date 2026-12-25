import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  connectDiscord,
  disconnectDiscord,
  exportAccountData,
  getDiscordAddress,
  getDiscordChannel,
  logSave,
  markDiscordGone,
  setFinishDate,
  setStatus,
  updateSave,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

describe("a player's Discord channel", () => {
  it("is where they said last, until they stop", async () => {
    const ana = await insertUser(db);
    expect(await getDiscordChannel(db, ana.id)).toBeNull();
    expect(await getDiscordAddress(db, ana.id)).toBeNull();
    await connectDiscord(db, ana.id, { sealedAddress: "one", name: "Captain Hook" });
    await connectDiscord(db, ana.id, { sealedAddress: "two", name: "Spidey" });
    expect(await getDiscordChannel(db, ana.id)).toMatchObject({ name: "Spidey", goneAt: null });
    expect(await getDiscordAddress(db, ana.id)).toBe("two");
    // Their copy of their data says it's connected, but not with what.
    const copy = await exportAccountData(db, ana.id);
    expect(copy.discordChannel).toMatchObject({ webhook: "Spidey" });
    expect(JSON.stringify(copy)).not.toContain('"two"');
    await disconnectDiscord(db, ana.id);
    expect(await getDiscordChannel(db, ana.id)).toBeNull();
  });

  it("gets nothing more once Discord lost it, unless they've connected another", async () => {
    const ana = await insertUser(db);
    await connectDiscord(db, ana.id, { sealedAddress: "one", name: "Captain Hook" });
    await markDiscordGone(db, ana.id, "an older one");
    expect(await getDiscordAddress(db, ana.id)).toBe("one");
    await markDiscordGone(db, ana.id, "one");
    expect(await getDiscordAddress(db, ana.id)).toBeNull();
    expect((await getDiscordChannel(db, ana.id))?.goneAt).toBeInstanceOf(Date);
    await connectDiscord(db, ana.id, { sealedAddress: "two", name: "Spidey" });
    expect(await getDiscordAddress(db, ana.id)).toBe("two");
  });
});

describe("what a change to the diary says to friends", () => {
  it("is a game just finished, or a review", async () => {
    const ana = await insertUser(db);
    const log = async (input: object) =>
      (await logSave(db, ana.id, { gameId: (await insertGame(db)).id, ...input })).news;
    expect(await log({ finishedOn: daysAgo(0) })).toMatchObject({
      finished: true,
      reviewed: false,
    });
    expect(await log({ finishedOn: daysAgo(6), rating: 8 })).toMatchObject({ finished: true });
    const review = { body: "Wow" };
    // An old one isn't news, but what they write about it now is.
    expect(await log({ finishedOn: daysAgo(30), review })).toMatchObject({
      finished: false,
      reviewed: true,
    });
    const nothing = { finished: false, reviewed: false };
    expect(await log({ finishedOn: daysAgo(30) })).toMatchObject(nothing);
    expect(await log({})).toMatchObject(nothing);
    expect(await log({ status: "playing", startedOn: daysAgo(1) })).toMatchObject(nothing);
    expect(await log({ status: "dropped", finishedOn: daysAgo(1) })).toMatchObject(nothing);
  });

  it("is said once: editing what was there isn't news", async () => {
    const ana = await insertUser(db);
    const game = await insertGame(db);
    const save = await logSave(db, ana.id, { gameId: game.id, status: "playing" });
    const change = async (input: object) => (await updateSave(db, ana.id, save.id, input)).news;
    const today = daysAgo(0);
    expect(await change({ status: "finished", finishedOn: today })).toEqual({
      saveId: save.id,
      finished: true,
      reviewed: false,
    });
    const nothing = { finished: false, reviewed: false };
    expect(await change({ finishedOn: daysAgo(1), rating: 9 })).toMatchObject(nothing);
    expect(await change({ review: { body: "Wow" } })).toMatchObject({
      finished: false,
      reviewed: true,
    });
    expect(await change({ review: { body: "Wow!" } })).toMatchObject(nothing);
  });

  it("is also the day they say they finished one", async () => {
    const ana = await insertUser(db);
    const finish = async (day: string) => {
      const { id } = await insertGame(db);
      await setStatus(db, ana.id, id, "finished");
      return (await setFinishDate(db, ana.id, id, day)).news;
    };
    expect((await finish(daysAgo(1))).finished).toBe(true);
    expect((await finish(daysAgo(400))).finished).toBe(false);
  });
});
