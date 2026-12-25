import { connectedAccounts } from "@memcard/db/schema";
import { createTestDb, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  blockUser,
  connectAccount,
  disconnectAccount,
  findSteamFriends,
  follow,
  inboxIds,
  listConnectedAccounts,
  listInbox,
  markInboxRead,
  stopBeingFound,
  summarizeUnread,
  suspendUser,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

/** A player with Steam connected; every one of them is on Steam with the ids of all the others. */
async function player(name: string) {
  const user = await insertUser(db, { name });
  const steamId = `steam-${name}`;
  await connectAccount(db, user.id, {
    provider: "steam",
    externalId: steamId,
    displayName: `x${name}x`,
  });
  return { ...user, steamId };
}
const names = (people: { name: string }[]) => people.map((person) => person.name);
const news = async (userId: string) =>
  (await listInbox(db, userId, { community: false })).map((item) =>
    item.kind === "steam_friend" ? `${item.actor.name} is here` : item.kind,
  );

describe("Steam friends", () => {
  it("find each other once both have looked, and hear about it once", async () => {
    const [me, ana, luis] = await Promise.all([player("Me"), player("Ana"), player("Luis")]);
    const all = [me, ana, luis].map((p) => p.steamId);
    const findable = async (id: string) => (await listConnectedAccounts(db, id))[0]?.findable;

    // Ana hasn't looked for hers: nobody finds her, and she isn't told anything.
    expect(await findable(me.id)).toBe(false);
    expect(await findSteamFriends(db, me.id, all)).toEqual([]);
    expect(await findable(me.id)).toBe(true);
    expect(await news(ana.id)).toEqual([]);

    // Now she has: she sees me, with the name I have there, and I hear that she's here.
    const [found, ...rest] = await findSteamFriends(db, ana.id, all);
    expect(rest).toEqual([]);
    expect(found).toMatchObject({ name: "Me", steamName: "xMex", following: false });
    expect(await news(me.id)).toEqual(["Ana is here"]);
    expect(await news(ana.id)).toEqual([]);
    expect(
      await summarizeUnread(db, me.id, { since: new Date(0), community: false }),
    ).toMatchObject({ steamFriends: 1, follows: 0 });

    // Looking again tells nobody a second time, also once they've read it.
    await markInboxRead(db, me.id, inboxIds(await listInbox(db, me.id, { community: false })));
    expect(names(await findSteamFriends(db, ana.id, all))).toEqual(["Me"]);
    expect(names(await findSteamFriends(db, me.id, all))).toEqual(["Ana"]);
    expect(await news(me.id)).toEqual(["Ana is here"]);

    // Someone who isn't a friend on Steam stays out, and so does whoever isn't connected.
    expect(await findSteamFriends(db, luis.id, [])).toEqual([]);
    expect(names(await findSteamFriends(db, me.id, [ana.steamId]))).toEqual(["Ana"]);
    expect(names(await findSteamFriends(db, me.id, all))).toEqual(["Ana", "Luis"]);
    const stranger = await insertUser(db);
    await expect(findSteamFriends(db, stranger.id, all)).rejects.toThrow("Steam account not found");
  });

  it("who already follow each other need no telling", async () => {
    const [me, ana] = await Promise.all([player("Me"), player("Ana")]);
    await findSteamFriends(db, me.id, []);
    await follow(db, me.id, ana.id);
    expect(await findSteamFriends(db, ana.id, [me.steamId])).toMatchObject([
      { name: "Me", followsYou: true, following: false },
    ]);
    expect(await news(me.id)).toEqual([]);
  });

  it("can't be looked for from a suspended account", async () => {
    const [me, ana, moderator] = await Promise.all([
      player("Me"),
      player("Ana"),
      insertUser(db, { role: "admin" }),
    ]);
    await findSteamFriends(db, ana.id, []);
    await suspendUser(db, moderator.id, me.id, { reason: "spam", days: 7, note: "" });
    await expect(findSteamFriends(db, me.id, [ana.steamId])).rejects.toThrow("suspended");
    expect(await news(ana.id)).toEqual([]);
  });

  it("aren't found any more when they stop it, block or change accounts", async () => {
    const [me, ana, luis] = await Promise.all([player("Me"), player("Ana"), player("Luis")]);
    const all = [me, ana, luis].map((p) => p.steamId);
    for (const { id } of [ana, luis, me]) await findSteamFriends(db, id, all);
    expect(names(await findSteamFriends(db, me.id, all))).toEqual(["Ana", "Luis"]);

    // Stopping takes back the news nobody has read yet.
    expect(await news(ana.id)).toEqual(["Me is here", "Luis is here"]);
    await stopBeingFound(db, luis.id);
    expect(names(await findSteamFriends(db, me.id, all))).toEqual(["Ana"]);
    expect(await news(ana.id)).toEqual(["Me is here"]);

    // Another Steam account has other friends: they choose again.
    await connectAccount(db, ana.id, {
      provider: "steam",
      externalId: "steam-Other",
      displayName: "other",
    });
    expect(await findSteamFriends(db, me.id, [...all, "steam-Other"])).toEqual([]);
    // Connecting the same one again changes nothing.
    await findSteamFriends(db, ana.id, []);
    await connectAccount(db, ana.id, {
      provider: "steam",
      externalId: "steam-Other",
      displayName: "renamed",
    });
    expect(await findSteamFriends(db, me.id, ["steam-Other"])).toMatchObject([
      { steamName: "renamed" },
    ]);

    await blockUser(db, ana.id, me.id);
    expect(await findSteamFriends(db, me.id, ["steam-Other"])).toEqual([]);
    expect(await findSteamFriends(db, ana.id, [me.steamId])).toEqual([]);

    // Nor once they disconnect, which takes the news back too.
    expect(await news(luis.id)).toEqual(["Me is here"]);
    await disconnectAccount(db, me.id, "steam");
    expect(await news(luis.id)).toEqual([]);
    expect(
      await db.select().from(connectedAccounts).where(eq(connectedAccounts.userId, me.id)),
    ).toEqual([]);
  });
});
