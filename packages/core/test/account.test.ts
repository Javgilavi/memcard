import { authAccounts, connectedAccounts, saves, users } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addSession,
  deleteAttemptsLeft,
  exportAccountData,
  follow,
  hasPassword,
  logSave,
  recordFailedDeleteAttempt,
  setSlots,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

describe("exportAccountData", () => {
  it("takes everything a player logged, and nothing of anyone else's", async () => {
    const ana = await insertUser(db, { name: "Ana", handle: "ana" });
    const ben = await insertUser(db, { handle: "ben" });
    const hades = await insertGame(db, { title: "Hades", slug: "hades-export" });
    const tunic = await insertGame(db, { title: "Tunic", slug: "tunic-export" });

    const save = await logSave(db, ana.id, {
      gameId: hades.id,
      finishedOn: "2025-03-10",
      rating: 9,
      review: { body: "Every run felt different.", hasSpoilers: false },
    });
    await addSession(db, ana.id, save.id, { playedOn: "2025-03-01", minutes: 90, note: "Elysium" });
    await setStatus(db, ana.id, tunic.id, "queued");
    await setSlots(db, ana.id, [hades.id, null, null, null]);
    await follow(db, ana.id, ben.id);
    await follow(db, ben.id, ana.id);
    await logSave(db, ben.id, { gameId: tunic.id, rating: 2 });
    await db.insert(authAccounts).values({
      id: "acc_1",
      accountId: ana.id,
      providerId: "credential",
      userId: ana.id,
      password: "scrypt-hash-must-not-leak",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.insert(connectedAccounts).values({
      userId: ana.id,
      provider: "steam",
      externalId: "76561198000000000",
      displayName: "ana_steam",
      encryptedApiKey: "encrypted-key-must-not-leak",
    });

    const data = await exportAccountData(db, ana.id, new Date("2026-10-15T10:00:00Z"));
    expect(data).toMatchObject({
      format: "memcard-export",
      version: 1,
      exportedAt: "2026-10-15T10:00:00.000Z",
      profile: { handle: "ana", name: "Ana" },
      signInMethods: ["credential"],
      slots: [{ position: 1, game: { slug: "hades-export" } }],
      following: [{ handle: "ben" }],
      followers: [{ handle: "ben" }],
      connectedAccounts: [{ provider: "steam", displayName: "ana_steam" }],
    });
    // Logging Hades as finished filed it in the library too.
    expect(data.library).toMatchObject([
      { game: { title: "Hades" }, status: "finished" },
      { game: { title: "Tunic" }, status: "queued" },
    ]);
    expect(data.saves).toEqual([
      expect.objectContaining({
        game: { title: "Hades", slug: "hades-export" },
        finishedOn: "2025-03-10",
        rating: 4.5,
        review: expect.objectContaining({ body: "Every run felt different.", hasSpoilers: false }),
        sessions: [{ playedOn: "2025-03-01", minutes: 90, note: "Elysium", source: "manual" }],
      }),
    ]);

    // It's a file people keep: no secrets, and nobody else's saves.
    const json = JSON.stringify(data);
    expect(json).not.toContain("must-not-leak");
    expect(json).not.toContain(ben.email);
    expect(data.saves).toHaveLength(1);
  });

  it("works for a player with nothing logged yet", async () => {
    const user = await insertUser(db);
    const data = await exportAccountData(db, user.id);
    expect(data).toMatchObject({ saves: [], library: [], following: [], signInMethods: [] });
  });

  it("refuses an unknown account", async () => {
    await expect(exportAccountData(db, "nobody")).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("deleting an account", () => {
  it("knows which accounts sign in with a password", async () => {
    const withPassword = await insertUser(db);
    const social = await insertUser(db);
    const values = { createdAt: new Date(), updatedAt: new Date() };
    await db.insert(authAccounts).values([
      {
        id: "a",
        accountId: "a",
        providerId: "credential",
        userId: withPassword.id,
        password: "h",
        ...values,
      },
      { id: "b", accountId: "b", providerId: "google", userId: social.id, ...values },
    ]);
    expect(await hasPassword(db, withPassword.id)).toBe(true);
    expect(await hasPassword(db, social.id)).toBe(false);
  });

  it("allows five wrong passwords an hour", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    const start = new Date("2026-10-15T10:00:00Z");
    expect(await deleteAttemptsLeft(db, user.id, start)).toBe(5);
    for (let i = 0; i < 5; i++) await recordFailedDeleteAttempt(db, user.id, start);
    expect(await deleteAttemptsLeft(db, user.id, start)).toBe(0);
    expect(await deleteAttemptsLeft(db, other.id, start)).toBe(5);
    const later = new Date(start.getTime() + 61 * 60 * 1000);
    expect(await deleteAttemptsLeft(db, user.id, later)).toBe(5);
  });

  // Deleting the user row is the whole deletion (Better Auth does it), so every
  // table that points at a user must cascade, including tables added later.
  it("takes everything with the user row: every reference to users cascades", async () => {
    const rules = await db.execute<{ table: string; rule: string }>(sql`
      select tc.table_name as "table", rc.delete_rule as rule
        from information_schema.referential_constraints rc
        join information_schema.table_constraints tc on tc.constraint_name = rc.constraint_name
        join information_schema.constraint_column_usage cu on cu.constraint_name = rc.unique_constraint_name
       where cu.table_name = 'users' and cu.column_name = 'id'`);
    expect(rules.length).toBeGreaterThan(10);
    expect(rules.filter((r) => r.rule !== "CASCADE")).toEqual([]);

    const user = await insertUser(db);
    const game = await insertGame(db);
    await logSave(db, user.id, {
      gameId: game.id,
      rating: 6,
      review: { body: "Gone soon.", hasSpoilers: false },
    });
    await db.delete(users).where(eq(users.id, user.id));
    expect(await db.select().from(saves).where(eq(saves.userId, user.id))).toEqual([]);
  });
});
