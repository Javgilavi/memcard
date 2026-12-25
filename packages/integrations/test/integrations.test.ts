import { SeedProvider, SteamStoreClient, syncCatalogue } from "@memcard/catalogue";
import {
  connectAccount,
  getStatus,
  listConnectedAccounts,
  listDiary,
  listPlaySessions,
  setAccountApiKey,
} from "@memcard/core";
import { connectedAccounts, games } from "@memcard/db/schema";
import { createTestDb, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  parseRiotId,
  readSteamFriends,
  serverSecrets,
  steamLoginUrl,
  syncDueAccounts,
  syncRiotAccount,
  syncSteamAccount,
  verifySteamLogin,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const SECRET = "test-secret-at-least-16-chars";
const json = (body: unknown) => Response.json(body);

describe("secrets", () => {
  it("round-trips and rejects tampering", () => {
    const sealed = encryptSecret("ABCDEF123456", SECRET);
    expect(sealed).not.toContain("ABCDEF");
    expect(decryptSecret(sealed, SECRET)).toBe("ABCDEF123456");
    const [iv, tag, data] = sealed.split(".");
    const tampered = [iv, tag, Buffer.from("x").toString("base64") + data].join(".");
    expect(() => decryptSecret(tampered, SECRET)).toThrow();
    // After a rotation: the new secret comes first, and what the old one sealed still opens.
    const rotated = serverSecrets({
      BETTER_AUTH_SECRETS: "1:a-new-and-much-longer-secret",
      BETTER_AUTH_SECRET: SECRET,
    });
    expect(rotated).toEqual(["a-new-and-much-longer-secret", SECRET]);
    expect(decryptSecret(sealed, rotated)).toBe("ABCDEF123456");
    expect(serverSecrets({ BETTER_AUTH_SECRET: SECRET })).toEqual([SECRET]);
    expect(serverSecrets({})).toEqual([]);
    expect(() => decryptSecret(sealed, "another-secret-of-16-chars")).toThrow();
  });
});

describe("Steam sign-in", () => {
  const callback = "http://localhost:3000/api/connect/steam/callback";
  const returnTo = `${callback}?state=abc`;
  const valid = () =>
    new URLSearchParams({
      "openid.ns": "http://specs.openid.net/auth/2.0",
      "openid.mode": "id_res",
      "openid.op_endpoint": "https://steamcommunity.com/openid/login",
      "openid.claimed_id": "https://steamcommunity.com/openid/id/76561198000000001",
      "openid.identity": "https://steamcommunity.com/openid/id/76561198000000001",
      "openid.return_to": returnTo,
      "openid.signed":
        "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
      "openid.response_nonce": "2026-10-01T10:00:00Zabc",
      "openid.sig": "sig",
    });

  it("builds the Steam login URL", () => {
    const url = new URL(steamLoginUrl(returnTo, "http://localhost:3000"));
    expect(url.origin + url.pathname).toBe("https://steamcommunity.com/openid/login");
    expect(url.searchParams.get("openid.mode")).toBe("checkid_setup");
  });

  it("accepts a response Steam confirms, and asks Steam to confirm it", async () => {
    let posted = "";
    const fetchFn = (async (_url: string, init?: RequestInit) => {
      posted = String(init?.body);
      return new Response("ns:http://specs.openid.net/auth/2.0\nis_valid:true\n");
    }) as typeof fetch;
    expect(await verifySteamLogin(valid(), returnTo, fetchFn)).toBe("76561198000000001");
    expect(posted).toContain("openid.mode=check_authentication");
  });

  it("rejects what Steam doesn't confirm, foreign endpoints and mismatched returns", async () => {
    const no = (async () => new Response("is_valid:false\n")) as unknown as typeof fetch;
    const yes = (async () => new Response("is_valid:true\n")) as unknown as typeof fetch;
    expect(await verifySteamLogin(valid(), returnTo, no)).toBeNull();
    const evil = valid();
    evil.set("openid.op_endpoint", "https://evil.example/openid/login");
    expect(await verifySteamLogin(evil, returnTo, yes)).toBeNull();
    const elsewhere = valid();
    elsewhere.set("openid.return_to", "https://evil.example/callback");
    expect(await verifySteamLogin(elsewhere, returnTo, yes)).toBeNull();
    const swapped = valid();
    swapped.set("openid.identity", "https://steamcommunity.com/openid/id/76561198000000002");
    expect(await verifySteamLogin(swapped, returnTo, yes)).toBeNull();
  });

  it("refuses replies that show us one account and Steam another", async () => {
    // Steam confirms the last of a repeated field; we used to read the first.
    const asked: string[] = [];
    const fetchFn = (async (_url: string, init?: RequestInit) => {
      asked.push(String(init?.body));
      return new Response("is_valid:true\n");
    }) as typeof fetch;
    const victim = "https://steamcommunity.com/openid/id/76561198000000009";
    const forged = new URLSearchParams([
      ["openid.claimed_id", victim],
      ["openid.identity", victim],
      ...valid(),
    ]);
    expect(await verifySteamLogin(forged, returnTo, fetchFn)).toBeNull();
    // A field Steam's signature doesn't cover proves nothing.
    const unsigned = valid();
    unsigned.set("openid.signed", "op_endpoint,return_to,response_nonce");
    expect(await verifySteamLogin(unsigned, returnTo, fetchFn)).toBeNull();
    // A reply meant for another sign-in (another one-time state).
    const other = valid();
    other.set("openid.return_to", `${callback}?state=xyz`);
    expect(await verifySteamLogin(other, returnTo, fetchFn)).toBeNull();
    expect(asked).toEqual([]);
  });

  it("gives up on a Steam that doesn't answer, so the page never hangs", async () => {
    let signal: AbortSignal | null | undefined;
    const stuck = (async (_url: string, init?: RequestInit) => {
      signal = init?.signal;
      throw new DOMException("The operation timed out.", "TimeoutError");
    }) as typeof fetch;
    expect(await verifySteamLogin(valid(), returnTo, stuck)).toBeNull();
    expect(signal).toBeInstanceOf(AbortSignal);
  });
});

describe("Steam sync", () => {
  /** A fake Steam: Web API for the library, store API for unknown games. */
  function fakeSteam(owned: unknown) {
    const fetchFn = (async (input: string | URL) => {
      const url = String(input);
      if (url.includes("GetOwnedGames")) return json(owned);
      if (url.includes("populartags")) return json([{ tagid: 1, name: "Roguelike" }]);
      if (url.includes("GetItems")) {
        return json({
          response: {
            store_items: [
              {
                appid: 999,
                item_type: 0,
                success: 1,
                visible: true,
                name: "Brand New Game",
                tags: [{ tagid: 1, weight: 10 }],
                assets: {
                  asset_url_format: `steam/apps/999/${"$"}{FILENAME}`,
                  library_capsule: "c.jpg",
                },
                release: { steam_release_date: 1_700_000_000 },
              },
            ],
          },
        });
      }
      return new Response("nope", { status: 404 });
    }) as typeof fetch;
    return {
      fetchFn,
      storeClient: new SteamStoreClient({ fetch: fetchFn, sleep: async () => {}, intervalMs: 0 }),
    };
  }

  it("imports played games, adds unknown ones to the catalogue, and sets statuses", async () => {
    await syncCatalogue(db, new SeedProvider());
    const user = await insertUser(db);
    await connectAccount(db, user.id, {
      provider: "steam",
      externalId: "76561198000000001",
      displayName: "ana",
    });
    const recently = Math.floor(Date.now() / 1000) - 3600;
    const { fetchFn, storeClient } = fakeSteam({
      response: {
        games: [
          { appid: 1145360, playtime_forever: 2400, rtime_last_played: recently }, // Hades, in the seed
          { appid: 999, playtime_forever: 60, rtime_last_played: 1_600_000_000 }, // unknown → imported
          { appid: 620, playtime_forever: 0 }, // owned, never played → ignored
        ],
      },
    });
    const outcome = await syncSteamAccount(db, user.id, {
      steamApiKey: "k",
      secret: SECRET,
      fetch: fetchFn,
      storeClient,
    });
    expect(outcome).toMatchObject({ status: "ok", games: 2 });

    const [hades] = await db.select().from(games).where(eq(games.slug, "hades"));
    const [added] = await db.select().from(games).where(eq(games.title, "Brand New Game"));
    expect(added).toBeDefined();
    expect(await getStatus(db, user.id, hades!.id)).toBe("playing");
    expect(await getStatus(db, user.id, added!.id)).toBe("paused");
    // In the library, not the diary: nothing says when those hours were played.
    expect(await listDiary(db, user.id)).toEqual([]);
    expect((await listConnectedAccounts(db, user.id))[0]).toMatchObject({ status: "ok" });
  });

  it("records what was played when the store doesn't answer, and asks about each app once a day", async () => {
    const user = await insertUser(db);
    await connectAccount(db, user.id, { provider: "steam", externalId: "7", displayName: "ana" });
    const owned = (async () =>
      json({
        response: { game_count: 1, games: [{ appid: 999, name: "Tool", playtime_forever: 50 }] },
      })) as typeof fetch;
    let asked = 0;
    const down = (async () => {
      asked += 1;
      return new Response("", { status: 400 });
    }) as typeof fetch;
    const config = {
      steamApiKey: "k",
      secret: SECRET,
      fetch: owned,
      storeClient: new SteamStoreClient({ fetch: down, sleep: async () => {} }),
    };
    expect(await syncSteamAccount(db, user.id, config)).toMatchObject({ status: "ok" });
    const first = asked;
    expect(first).toBeGreaterThan(0);
    expect(await syncSteamAccount(db, user.id, config)).toMatchObject({ status: "ok" });
    expect(asked).toBe(first);
    const yesterday = new Date(Date.now() - 86_400_000);
    await db.update(connectedAccounts).set({ playtimeSyncedAt: yesterday });
    await syncSteamAccount(db, user.id, config);
    expect(asked).toBeGreaterThan(first);
  });

  it("reports a private library, and uses the user's own key when given", async () => {
    await syncCatalogue(db, new SeedProvider());
    const user = await insertUser(db);
    await connectAccount(db, user.id, {
      provider: "steam",
      externalId: "76561198000000001",
      displayName: "ana",
    });
    let usedKey = "";
    const fetchFn = (async (input: string | URL) => {
      usedKey = new URL(String(input)).searchParams.get("key") ?? "";
      return json({ response: {} });
    }) as typeof fetch;
    expect(
      await syncSteamAccount(db, user.id, { steamApiKey: "site", secret: SECRET, fetch: fetchFn }),
    ).toEqual({
      status: "private",
    });
    expect(usedKey).toBe("site");
    await setAccountApiKey(db, user.id, "steam", encryptSecret("PERSONAL", SECRET));
    await syncSteamAccount(db, user.id, { steamApiKey: "site", secret: SECRET, fetch: fetchFn });
    expect(usedKey).toBe("PERSONAL");
  });

  it("reads who their friends are, and says when the list is private or Steam won't answer", async () => {
    const user = await insertUser(db);
    let answer = json({
      friendslist: {
        friends: [
          { steamid: "76561198000000002", relationship: "friend", friend_since: 1_600_000_000 },
          { steamid: "76561198000000003", relationship: "friend", friend_since: 0 },
        ],
      },
    });
    const asked: URL[] = [];
    const config = {
      steamApiKey: "site",
      secret: SECRET,
      fetch: (async (input: string | URL) => {
        asked.push(new URL(String(input)));
        return answer;
      }) as typeof fetch,
    };
    expect(await readSteamFriends(db, user.id, config)).toEqual({
      status: "error",
      error: "Steam isn't connected",
    });
    expect(asked).toEqual([]);

    await connectAccount(db, user.id, {
      provider: "steam",
      externalId: "76561198000000001",
      displayName: "ana",
    });
    expect(await readSteamFriends(db, user.id, config)).toEqual({
      status: "ok",
      ids: ["76561198000000002", "76561198000000003"],
    });
    expect(asked[0]?.pathname).toBe("/ISteamUser/GetFriendList/v1/");
    expect(asked[0]?.searchParams.get("steamid")).toBe("76561198000000001");

    // Nobody added yet; a private list; a key Steam doesn't take; no key at all.
    answer = json({ friendslist: {} });
    expect(await readSteamFriends(db, user.id, config)).toEqual({ status: "ok", ids: [] });
    answer = new Response("Unauthorized", { status: 401 });
    expect(await readSteamFriends(db, user.id, config)).toEqual({ status: "private" });
    answer = new Response("Forbidden", { status: 403 });
    expect(await readSteamFriends(db, user.id, config)).toEqual({
      status: "error",
      error: "Steam rejected the API key",
    });
    expect(
      await readSteamFriends(db, user.id, { ...config, steamApiKey: undefined }),
    ).toMatchObject({ status: "error", error: expect.stringContaining("Steam Web API key") });
  });
});

describe("Riot sync", () => {
  it("parses Riot IDs", () => {
    expect(parseRiotId("Faker#KR1")).toEqual({ gameName: "Faker", tagLine: "KR1" });
    expect(parseRiotId("no tag")).toBeNull();
  });

  it("turns recent matches into daily League of Legends sessions", async () => {
    await syncCatalogue(db, new SeedProvider());
    const user = await insertUser(db);
    await connectAccount(db, user.id, {
      provider: "riot",
      externalId: "puuid-1",
      displayName: "Ana#EUW",
      region: "europe",
    });
    const start = Date.now() - 86_400_000;
    const fetchFn = (async (input: string | URL) => {
      const url = String(input);
      if (url.includes("/ids")) return json(["EUW_1", "EUW_2"]);
      const id = url.split("/").pop();
      return json({
        info: {
          gameStartTimestamp: start + (id === "EUW_2" ? 3_600_000 : 0),
          gameCreation: start,
          gameDuration: 1800,
          participants: [
            {
              puuid: "puuid-1",
              win: id === "EUW_1",
              championName: id === "EUW_1" ? "Jinx" : "Ahri",
            },
          ],
        },
      });
    }) as typeof fetch;
    const outcome = await syncRiotAccount(db, user.id, {
      riotApiKey: "RGAPI-x",
      secret: SECRET,
      fetch: fetchFn,
    });
    expect(outcome).toMatchObject({ status: "ok", minutes: 60 });
    const diary = await listDiary(db, user.id);
    expect(diary.map((d) => d.game.title)).toEqual(["League of Legends"]);
  });

  it("never replaces a day it only read half of", async () => {
    await syncCatalogue(db, new SeedProvider());
    const user = await insertUser(db);
    await connectAccount(db, user.id, {
      provider: "riot",
      externalId: "puuid-1",
      displayName: "Ana#EUW",
      region: "europe",
    });
    // Riot, as it was: a morning match two days ago, and one yesterday.
    const midnight = Math.floor(Date.now() / 86_400_000) * 86_400_000;
    const starts = [midnight - 2 * 86_400_000 + 60_000, midnight - 86_400_000 + 60_000];
    const fetchFn = (async (input: string | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/ids")) {
        const since = Number(url.searchParams.get("startTime")) * 1000;
        return json(starts.flatMap((s, i) => (s >= since ? [`EUW_${i}`] : [])));
      }
      const start = starts[Number(url.pathname.slice(-1))] as number;
      return json({
        info: {
          gameStartTimestamp: start,
          gameCreation: start,
          gameDuration: 1800,
          participants: [{ puuid: "puuid-1", win: true, championName: "Jinx" }],
        },
      });
    }) as typeof fetch;
    const config = { riotApiKey: "RGAPI-x", secret: SECRET, fetch: fetchFn };
    await syncRiotAccount(db, user.id, config);
    await syncRiotAccount(db, user.id, config);
    const sessions = await listPlaySessions(db, user.id);
    expect(sessions.map((s) => s.minutes)).toEqual([30, 30]);
  });

  it("reports a missing key as an error on the account", async () => {
    const user = await insertUser(db);
    await connectAccount(db, user.id, {
      provider: "riot",
      externalId: "p",
      displayName: "x#1",
      region: "europe",
    });
    expect(await syncRiotAccount(db, user.id, { secret: SECRET })).toMatchObject({
      status: "error",
    });
    expect((await listConnectedAccounts(db, user.id))[0]).toMatchObject({ status: "error" });
  });
});

describe("syncing the accounts that are due", () => {
  it("starts with the least recently synced, and stops starting new ones at the deadline", async () => {
    const [fresh, never] = [await insertUser(db), await insertUser(db)];
    for (const [user, id] of [
      [fresh, "fresh"],
      [never, "never"],
    ] as const) {
      await connectAccount(db, user.id, {
        provider: "riot",
        externalId: `puuid-${id}`,
        displayName: `${id}#EUW`,
        region: "europe",
      });
    }
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
    const both = { createdAt: hoursAgo(48) };
    await db.update(connectedAccounts).set(both);
    await db
      .update(connectedAccounts)
      .set({ lastSyncedAt: hoursAgo(12) })
      .where(eq(connectedAccounts.userId, fresh.id));

    // No time left: nothing starts.
    const none = await syncDueAccounts(db, { secret: SECRET }, { deadline: 0, now: () => 0 });
    expect(none).toEqual({ results: [], skipped: 2 });

    // Time for one account: the one never synced goes first.
    let clock = 0;
    const one = await syncDueAccounts(db, { secret: SECRET }, { deadline: 1, now: () => clock++ });
    expect(one.results.map((r) => r.userId)).toEqual([never.id]);
    expect(one.skipped).toBe(1);

    // No deadline: whoever is left, and nobody twice.
    const rest = await syncDueAccounts(db, { secret: SECRET });
    expect(rest.results.map((r) => r.userId)).toEqual([fresh.id]);
    expect((await syncDueAccounts(db, { secret: SECRET })).results).toEqual([]);
  });
});
