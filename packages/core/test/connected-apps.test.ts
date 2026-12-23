import {
  oauthAccessTokens,
  oauthClients,
  oauthConsents,
  oauthRefreshTokens,
} from "@memcard/db/schema";
import { createTestDb, insertUser, resetDb } from "@memcard/db/testing";
import { eq, ne } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  admitAppRegistration,
  disconnectAllApps,
  disconnectApp,
  getOAuthClient,
  HOURLY_LIMITS,
  isAppConnected,
  listConnectedApps,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

async function connect(userId: string, clientId: string, scopes: string[]) {
  await db
    .insert(oauthClients)
    .values({
      id: `c_${clientId}`,
      clientId,
      name: `App ${clientId}`,
      redirectUris: ["https://x.test/cb"],
    })
    .onConflictDoNothing();
  await db.insert(oauthConsents).values({
    id: `consent_${clientId}_${userId}`,
    clientId,
    userId,
    scopes,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.insert(oauthRefreshTokens).values({
    id: `rt_${clientId}_${userId}`,
    token: `rt-${clientId}-${userId}`,
    clientId,
    userId,
    scopes,
    expiresAt: new Date(Date.now() + 86_400_000),
    createdAt: new Date(),
  });
  await db.insert(oauthAccessTokens).values({
    id: `at_${clientId}_${userId}`,
    token: `at-${clientId}-${userId}`,
    clientId,
    userId,
    scopes,
    refreshId: `rt_${clientId}_${userId}`,
    expiresAt: new Date(Date.now() + 3_600_000),
    createdAt: new Date(),
  });
}

describe("assistants connected to an account", () => {
  it("lists a player's assistants and nobody else's", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    await connect(ana.id, "claude", ["openid", "diary:read", "diary:write"]);
    await connect(ben.id, "chatgpt", ["openid", "diary:read"]);

    const apps = await listConnectedApps(db, ana.id);
    expect(apps).toHaveLength(1);
    expect(apps[0]).toMatchObject({
      clientId: "claude",
      name: "App claude",
      scopes: ["openid", "diary:read", "diary:write"],
    });
    expect(await isAppConnected(db, ana.id, "claude")).toBe(true);
    expect(await isAppConnected(db, ana.id, "chatgpt")).toBe(false);
    expect(await getOAuthClient(db, "claude")).toMatchObject({
      clientId: "claude",
      name: "App claude",
    });
    expect(await getOAuthClient(db, "nope")).toBeNull();
  });

  it("disconnecting removes the consent and every token, for that player only", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    await connect(ana.id, "claude", ["diary:read"]);
    await connect(ben.id, "claude", ["diary:read"]);

    await disconnectApp(db, ana.id, "claude");
    expect(await isAppConnected(db, ana.id, "claude")).toBe(false);
    expect(await listConnectedApps(db, ana.id)).toEqual([]);
    expect(
      await db.select().from(oauthAccessTokens).where(eq(oauthAccessTokens.userId, ana.id)),
    ).toEqual([]);
    expect(
      await db.select().from(oauthRefreshTokens).where(eq(oauthRefreshTokens.userId, ana.id)),
    ).toEqual([]);
    // Ben's connection to the same assistant stands.
    expect(await isAppConnected(db, ben.id, "claude")).toBe(true);
    expect(
      await db.select().from(oauthAccessTokens).where(eq(oauthAccessTokens.userId, ben.id)),
    ).toHaveLength(1);
  });

  it("disconnects every assistant of one player, and nobody else's", async () => {
    const [ana, ben] = [await insertUser(db), await insertUser(db)];
    await connect(ana.id, "claude", ["diary:read"]);
    await connect(ana.id, "chatgpt", ["diary:read"]);
    await connect(ben.id, "claude", ["diary:read"]);
    await disconnectAllApps(db, ana.id);
    expect(await listConnectedApps(db, ana.id)).toEqual([]);
    const left = await db.select({ userId: oauthRefreshTokens.userId }).from(oauthRefreshTokens);
    expect(left).toEqual([{ userId: ben.id }]);
    expect(await isAppConnected(db, ben.id, "claude")).toBe(true);
  });
});

describe("assistants registering", () => {
  it("refuses long ones, counts them per address, and drops those nobody connected", async () => {
    const user = await insertUser(db);
    await connect(user.id, "used", ["diary:read"]);
    await db.insert(oauthClients).values(
      ["old", "new"].map((id) => ({
        id,
        clientId: id,
        redirectUris: ["https://x.test/cb"],
        createdAt: new Date(),
      })),
    );
    const monthsAgo = new Date(Date.now() - 60 * 86_400_000);
    await db.update(oauthClients).set({ createdAt: monthsAgo }).where(ne(oauthClients.id, "new"));

    const body = { client_name: "Claude" };
    await admitAppRegistration(db, { address: "192.0.2.1", body });
    expect(await getOAuthClient(db, "old")).toBeNull();
    expect(await getOAuthClient(db, "new")).not.toBeNull();
    expect(await getOAuthClient(db, "used")).not.toBeNull();

    const long = { client_name: "x".repeat(9_000) };
    await expect(admitAppRegistration(db, { address: "192.0.2.1", body: long })).rejects.toThrow(
      "too long",
    );
    for (let i = 1; i < HOURLY_LIMITS["register-app"]; i++)
      await admitAppRegistration(db, { address: "192.0.2.1", body });
    await expect(admitAppRegistration(db, { address: "192.0.2.1", body })).rejects.toMatchObject({
      code: "rate_limited",
    });
    await admitAppRegistration(db, { address: "192.0.2.2", body });
  });
});
