import { authAccounts, authVerifications, connectedAccounts } from "@memcard/db/schema";
import { createTestDb, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  allowSteamSignIn,
  checkNewSteamPlayer,
  connectAccount,
  disconnectAccount,
  findSteamPlayer,
  getSteamSignIn,
  HOURLY_LIMITS,
  isRateLimited,
  STEAM_SIGN_IN,
  secureLinkedAccount,
  secureResetAccount,
  stopSteamSignIn,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const MINE = "76561198000000001";
const steam = (externalId: string) => ({
  provider: "steam" as const,
  externalId,
  displayName: "Somebody",
});

const method = (userId: string, providerId: string, accountId = userId) =>
  db.insert(authAccounts).values({
    id: `${providerId}-${userId}`,
    accountId,
    providerId,
    userId,
    password: providerId === "credential" ? "hash" : null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

/** A player with a password who has connected Steam. */
async function connected() {
  const ana = await insertUser(db, { handle: "ana" });
  await method(ana.id, "credential");
  await connectAccount(db, ana.id, steam(MINE));
  return ana;
}

/** A player who made their account with Steam. */
async function madeWithSteam() {
  const bo = await insertUser(db, { handle: "bo" });
  await method(bo.id, STEAM_SIGN_IN, MINE);
  await connectAccount(db, bo.id, steam(MINE));
  return bo;
}

describe("signing in with Steam", () => {
  it("needs more than a connected account: the player has to turn it on", async () => {
    expect(await findSteamPlayer(db, MINE)).toBeNull();
    const ana = await connected();
    expect(await findSteamPlayer(db, MINE)).toEqual({ userId: ana.id, signsIn: false });
    expect(await getSteamSignIn(db, ana.id)).toBe("off");

    await allowSteamSignIn(db, ana.id);
    // Twice is the same as once.
    await allowSteamSignIn(db, ana.id);
    expect(await findSteamPlayer(db, MINE)).toEqual({ userId: ana.id, signsIn: true });
    expect(await getSteamSignIn(db, ana.id)).toBe("on");
    expect(await findSteamPlayer(db, "76561198000000002")).toBeNull();

    await stopSteamSignIn(db, ana.id);
    expect(await findSteamPlayer(db, MINE)).toEqual({ userId: ana.id, signsIn: false });
  });

  it("can't be turned on without a connected Steam account", async () => {
    const ana = await insertUser(db);
    await expect(allowSteamSignIn(db, ana.id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("ends when Steam is disconnected", async () => {
    const ana = await connected();
    await allowSteamSignIn(db, ana.id);
    await disconnectAccount(db, ana.id, "steam");
    expect(await findSteamPlayer(db, MINE)).toBeNull();
    expect(await getSteamSignIn(db, ana.id)).toBe("off");
  });

  it("stays while it's the only way in", async () => {
    const bo = await madeWithSteam();
    expect(await getSteamSignIn(db, bo.id)).toBe("only");
    await expect(stopSteamSignIn(db, bo.id)).rejects.toMatchObject({ code: "conflict" });
    await expect(disconnectAccount(db, bo.id, "steam")).rejects.toMatchObject({ code: "conflict" });
    // Nothing went halfway.
    expect(await findSteamPlayer(db, MINE)).toEqual({ userId: bo.id, signsIn: true });
    expect(await db.select().from(connectedAccounts)).toHaveLength(1);

    // An account with a password row that has no password in it is no way in either.
    await method(bo.id, "credential");
    await db
      .update(authAccounts)
      .set({ password: null })
      .where(eq(authAccounts.providerId, "credential"));
    expect(await getSteamSignIn(db, bo.id)).toBe("only");
  });

  it("isn't moved to another Steam account by connecting that one", async () => {
    const bo = await madeWithSteam();
    await expect(connectAccount(db, bo.id, steam("76561198000000002"))).rejects.toMatchObject({
      code: "forbidden",
    });
    // The same one again is fine.
    await connectAccount(db, bo.id, { ...steam(MINE), displayName: "Another name" });
    const [row] = await db.select().from(connectedAccounts);
    expect(row).toMatchObject({ externalId: MINE, displayName: "Another name" });
  });

  it("goes with the password when someone proves the address is theirs", async () => {
    const reset = await connected();
    await allowSteamSignIn(db, reset.id);
    await secureResetAccount(db, reset.id);
    expect(await getSteamSignIn(db, reset.id)).toBe("off");

    await resetDb(db);
    const linked = await madeWithSteam();
    expect(await secureLinkedAccount(db, linked.id)).toBe(true);
    expect(await getSteamSignIn(db, linked.id)).toBe("off");
    // What it brought stays.
    expect(await db.select().from(connectedAccounts)).toHaveLength(1);
  });
});

describe("a new account that comes from Steam", () => {
  const input = { name: " Cleo ", handle: "Cleo", email: " Cleo@Example.test " };

  it("gets a tidy name, handle and address", async () => {
    expect(await checkNewSteamPlayer(db, MINE, input)).toEqual({
      name: "Cleo",
      handle: "cleo",
      email: "cleo@example.test",
    });
  });

  it("says which field is wrong", async () => {
    await expect(
      checkNewSteamPlayer(db, MINE, { name: "", handle: "no", email: "cleo" }),
    ).rejects.toMatchObject({
      code: "invalid",
      fields: {
        name: "Enter a display name",
        handle: expect.stringContaining("3–20 characters"),
        email: "Enter an email address",
      },
    });
    const ana = await insertUser(db, { handle: "cleo" });
    await expect(
      checkNewSteamPlayer(db, MINE, { ...input, email: ana.email.toUpperCase() }),
    ).rejects.toMatchObject({
      code: "conflict",
      fields: {
        handle: "That handle is taken",
        email: "There's already an account with this email",
      },
    });
  });

  it("has so many tries an hour, and doesn't keep whose they are", async () => {
    for (let i = 0; i < HOURLY_LIMITS["steam-sign-up"]; i++)
      await checkNewSteamPlayer(db, MINE, input);
    await expect(checkNewSteamPlayer(db, MINE, input)).rejects.toSatisfy(isRateLimited);
    await checkNewSteamPlayer(db, "76561198000000002", input);
    const kept = JSON.stringify(await db.select().from(authVerifications));
    expect(kept).not.toContain(MINE);
  });
});
