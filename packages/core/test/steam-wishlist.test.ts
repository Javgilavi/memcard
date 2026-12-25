import { gameLinks } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addSteamWishlist,
  applyPlaytime,
  connectAccount,
  disconnectAccount,
  exportAccountData,
  getStatus,
  listByStatus,
  listConnectedAccounts,
  logSave,
  queueBoughtWishes,
  setStatus,
  stopSteamWishlist,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const STEAM_ID = "76561198000000001";
const until = new Date("2026-12-20T10:00:00Z");
const from = { readFrom: STEAM_ID, until };
const page = (app: number) => `https://store.steampowered.com/app/${app}/`;

const connect = (userId: string, externalId = STEAM_ID) =>
  connectAccount(db, userId, { provider: "steam", externalId, displayName: "Ana" });

async function player() {
  const user = await insertUser(db);
  await connect(user.id);
  return user.id;
}

let app = 100;
async function onSteam(title: string) {
  const game = await insertGame(db, { title });
  app += 1;
  await db.insert(gameLinks).values({ gameId: game.id, kind: "steam", url: page(app) });
  return { id: game.id, url: page(app) };
}

const wishlist = async (userId: string) =>
  (await listByStatus(db, userId, "wishlist")).map((game) => game.title);
const brought = async (userId: string) => (await listConnectedAccounts(db, userId))[0]?.wishlist;

describe("a Steam wishlist", () => {
  it("comes in Steam's order, and leaves alone what the player chose or logged", async () => {
    const ana = await player();
    const [b, a, queued, dropped, logged] = [
      await onSteam("B, wished for last"),
      await onSteam("A, wished for first"),
      await onSteam("Queued"),
      await onSteam("Dropped"),
      await onSteam("Logged"),
    ];
    await setStatus(db, ana, queued.id, "queued");
    await setStatus(db, ana, dropped.id, "dropped");
    await logSave(db, ana, { gameId: logged.id });
    await setStatus(db, ana, logged.id, null);
    expect(await brought(ana)).toBe(false);

    const all = [b.id, a.id, b.id, queued.id, dropped.id, logged.id];
    expect(await addSteamWishlist(db, ana, all, from)).toBe(2);
    expect(await wishlist(ana)).toEqual(["B, wished for last", "A, wished for first"]);
    expect(await getStatus(db, ana, queued.id)).toBe("queued");
    expect(await getStatus(db, ana, dropped.id)).toBe("dropped");
    expect(await getStatus(db, ana, logged.id)).toBeNull();
    expect(await brought(ana)).toBe(true);
    // Again: nothing new. And nobody else's.
    expect(await addSteamWishlist(db, ana, all, from)).toBe(0);
    expect(await addSteamWishlist(db, ana, [], from)).toBe(0);
    expect(await wishlist((await insertUser(db)).id)).toEqual([]);

    const exported = await exportAccountData(db, ana);
    expect(exported.connectedAccounts[0]?.wishlistBroughtUntil).toEqual(until);
    await stopSteamWishlist(db, ana);
    expect(await brought(ana)).toBe(false);
    expect(await wishlist(ana)).toHaveLength(2);
  });

  it("isn't written for an account that was disconnected or replaced meanwhile", async () => {
    const ana = await player();
    const game = await onSteam("Wished");
    await addSteamWishlist(db, ana, [], from);
    await connect(ana, "76561198000000002");
    expect(await brought(ana)).toBe(false); // Another account, another wishlist.
    expect(await addSteamWishlist(db, ana, [game.id], from)).toBe(0);
    await disconnectAccount(db, ana, "steam");
    expect(await addSteamWishlist(db, ana, [game.id], from)).toBe(0);
    expect(await wishlist(ana)).toEqual([]);
  });

  it("sends what they buy to their queue, unless they chose it here themselves", async () => {
    const ana = await player();
    const [bought, wished, own, taken] = [
      await onSteam("Bought"),
      await onSteam("Still wished for"),
      await onSteam("Wished for here too"),
      await onSteam("Chosen again here"),
    ];
    await setStatus(db, ana, own.id, "wishlist");
    await addSteamWishlist(db, ana, [bought.id, wished.id, own.id, taken.id], from);
    await setStatus(db, ana, taken.id, "wishlist");
    const owned = [bought.url, own.url, taken.url, page(1)];
    expect(await queueBoughtWishes(db, ana, owned)).toBe(1);
    expect(await queueBoughtWishes(db, ana, owned)).toBe(0);
    expect(await queueBoughtWishes(db, ana, [])).toBe(0);
    expect(await getStatus(db, ana, bought.id)).toBe("queued");
    expect((await wishlist(ana)).sort()).toEqual([
      "Chosen again here",
      "Still wished for",
      "Wished for here too",
    ]);
  });

  it("goes with the account when they want what it brought in gone", async () => {
    const ana = await player();
    const [wished, bought, played, own, rated] = [
      await onSteam("Wished"),
      await onSteam("Bought"),
      await onSteam("Bought and played"),
      await onSteam("Chosen here"),
      await onSteam("Rated since"),
    ];
    const all = [wished.id, bought.id, played.id, own.id, rated.id];
    await addSteamWishlist(db, ana, all, from);
    await queueBoughtWishes(db, ana, [bought.url, played.url]);
    const total = (minutesTotal: number) => [
      { gameId: played.id, externalGameId: "1", minutesTotal, lastPlayedAt: null },
    ];
    await applyPlaytime(db, ana, "steam", total(10), new Date("2026-12-20T10:00:00Z"));
    await applyPlaytime(db, ana, "steam", total(40), new Date("2026-12-20T11:00:00Z"));
    expect(await getStatus(db, ana, played.id)).toBe("playing");
    await setStatus(db, ana, own.id, "queued");
    await logSave(db, ana, { gameId: rated.id, rating: 8 });

    await disconnectAccount(db, ana, "steam", { removeImported: true });
    const left = async (id: string) => getStatus(db, ana, id);
    expect(await left(wished.id)).toBeNull();
    expect(await left(bought.id)).toBeNull();
    expect(await left(played.id)).toBeNull();
    expect(await left(own.id)).toBe("queued");
  });
});
