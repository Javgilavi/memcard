import {
  authAccounts,
  authSessions,
  authVerifications,
  connectedAccounts,
  gameStats,
  saves,
  users,
} from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addSession,
  exportAccountData,
  follow,
  forgetDeletedAccount,
  hasPassword,
  likeReview,
  listSavedGameIds,
  logSave,
  needsEmailVerification,
  recomputeGameStatsFor,
  releaseDeleteAttempt,
  requireEmailVerification,
  reserveDeleteAttempt,
  secureLinkedAccount,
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
    const bensReview = await logSave(db, ben.id, {
      gameId: hades.id,
      rating: 8,
      review: { body: "Ben's take.", hasSpoilers: false },
    });
    await likeReview(db, ana.id, bensReview.id);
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

    await db.insert(authSessions).values({
      id: "sess_1",
      token: "session-token-must-not-leak",
      userId: ana.id,
      expiresAt: new Date("2026-11-01T00:00:00Z"),
      ipAddress: "203.0.113.5",
      userAgent: "Firefox",
      createdAt: new Date(),
      updatedAt: new Date(),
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
      community: { threads: [], replies: [], helpfulVotes: [], reports: [] },
      sessions: [{ ipAddress: "203.0.113.5", userAgent: "Firefox" }],
      likedReviews: [{ review: bensReview.id, game: { slug: "hades-export" }, author: "ben" }],
      notifications: [{ kind: "follow", from: "ben" }],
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
        sessions: [
          {
            playedOn: "2025-03-01",
            minutes: 90,
            note: "Elysium",
            source: "manual",
            startedAt: null,
            endedAt: null,
          },
        ],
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

  it("allows five password checks an hour, even when they arrive at once", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    const start = new Date("2026-10-15T10:00:00Z");
    const tries = await Promise.all(
      Array.from({ length: 12 }, () => reserveDeleteAttempt(db, user.id, start)),
    );
    // Never more than five get through, however they interleave.
    expect(tries.filter(Boolean).length).toBeLessThanOrEqual(5);
    // Those that got through were wrong passwords (kept); top up to five, then it stops.
    const kept = tries.filter(Boolean).length;
    for (let i = kept; i < 5; i++)
      expect(await reserveDeleteAttempt(db, user.id, start)).not.toBeNull();
    expect(await reserveDeleteAttempt(db, user.id, start)).toBeNull();
    expect(await reserveDeleteAttempt(db, other.id, start)).not.toBeNull();
    const later = new Date(start.getTime() + 61 * 60 * 1000);
    expect(await reserveDeleteAttempt(db, user.id, later)).not.toBeNull();
  });

  it("gives back a check that wasn't a wrong password", async () => {
    const user = await insertUser(db);
    const now = new Date();
    for (let i = 0; i < 5; i++) {
      const id = await reserveDeleteAttempt(db, user.id, now);
      await releaseDeleteAttempt(db, id as string);
    }
    expect(await reserveDeleteAttempt(db, user.id, now)).not.toBeNull();
  });

  it("cleans up what the cascade can't reach", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    await reserveDeleteAttempt(db, user.id);
    await reserveDeleteAttempt(db, other.id);
    const values = {
      createdAt: new Date(),
      updatedAt: new Date(),
      expiresAt: new Date(Date.now() + 3_600_000),
    };
    await db.insert(authVerifications).values([
      { id: "r1", identifier: "reset-password:tok1", value: user.id, ...values },
      { id: "r2", identifier: "reset-email-sent:x", value: user.id, ...values },
    ]);
    await forgetDeletedAccount(db, user.id);
    const left = await db.select().from(authVerifications);
    expect(left.map((r) => r.identifier).sort()).toEqual(
      [expect.stringMatching(/^delete-account-attempt:/), "reset-email-sent:x"].sort(),
    );
    expect(left.find((r) => r.identifier.startsWith("delete"))?.value).toBe(other.id);
    // The sent-email record still counts toward the site's limit, without the id.
    expect(left.find((r) => r.identifier === "reset-email-sent:x")?.value).toBe("");
  });

  // Deleting the user row is the whole deletion (Better Auth does it), so every
  // table that points at a user must cascade, including tables added later.
  it("takes everything with the user row: every reference to users cascades", async () => {
    const rules = await db.execute<{ column: string; rule: string }>(sql`
      select kc.table_name || '.' || kc.column_name as "column", rc.delete_rule as rule
        from information_schema.referential_constraints rc
        join information_schema.key_column_usage kc on kc.constraint_name = rc.constraint_name
        join information_schema.constraint_column_usage cu on cu.constraint_name = rc.unique_constraint_name
       where cu.table_name = 'users' and cu.column_name = 'id'`);
    expect(rules.length).toBeGreaterThan(10);
    // All but who decided, as a moderator: that's emptied, and the decision about someone else stays.
    const kept = rules.filter((r) => r.rule !== "CASCADE");
    expect(kept.every((r) => r.rule === "SET NULL")).toBe(true);
    expect(kept.map((r) => r.column).sort()).toEqual([
      "moderation_notices.answered_by",
      "moderation_notices.moderator_id",
      "user_suspensions.moderator_id",
    ]);

    const user = await insertUser(db);
    const game = await insertGame(db);
    await logSave(db, user.id, {
      gameId: game.id,
      rating: 6,
      review: { body: "Gone soon.", hasSpoilers: false },
    });
    const gameIds = await listSavedGameIds(db, user.id);
    await db.delete(users).where(eq(users.id, user.id));
    expect(await db.select().from(saves).where(eq(saves.userId, user.id))).toEqual([]);
    // Its ratings leave the game's numbers too.
    await recomputeGameStatsFor(db, gameIds);
    const [stats] = await db.select().from(gameStats).where(eq(gameStats.gameId, game.id));
    expect(stats).toMatchObject({ saveCount: 0, ratingCount: 0, ratingAvg: null, reviewCount: 0 });
  });
});

describe("linking a Google or Discord sign-in", () => {
  const now = () => ({ createdAt: new Date(), updatedAt: new Date() });

  it("drops a password someone else may have set, and every session", async () => {
    const owner = await insertUser(db);
    const other = await insertUser(db);
    await db.insert(authAccounts).values([
      {
        id: "pw",
        accountId: owner.id,
        providerId: "credential",
        userId: owner.id,
        password: "h",
        ...now(),
      },
      { id: "g", accountId: "google-1", providerId: "google", userId: owner.id, ...now() },
      {
        id: "pw2",
        accountId: other.id,
        providerId: "credential",
        userId: other.id,
        password: "h",
        ...now(),
      },
    ]);
    const session = (id: string, userId: string) => ({
      id,
      token: `token-${id}`,
      userId,
      expiresAt: new Date(Date.now() + 86_400_000),
      ...now(),
    });
    await db.insert(authSessions).values([session("s1", owner.id), session("s2", other.id)]);
    await requireEmailVerification(db, owner.id);

    expect(await secureLinkedAccount(db, owner.id)).toBe(true);
    expect(await hasPassword(db, owner.id)).toBe(false);
    expect(await needsEmailVerification(db, owner.id)).toBe(false);
    const sessions = await db.select({ id: authSessions.id }).from(authSessions);
    expect(sessions.map((s) => s.id)).toEqual(["s2"]);
    // The Google account and everyone else's stay.
    const accounts = await db.select({ id: authAccounts.id }).from(authAccounts);
    expect(accounts.map((a) => a.id).sort()).toEqual(["g", "pw2"]);
  });

  it("leaves an account without a password, and its sessions, alone", async () => {
    const owner = await insertUser(db);
    await db.insert(authSessions).values({
      id: "s1",
      token: "t1",
      userId: owner.id,
      expiresAt: new Date(Date.now() + 86_400_000),
      ...now(),
    });
    expect(await secureLinkedAccount(db, owner.id)).toBe(false);
    expect(await db.select().from(authSessions)).toHaveLength(1);
  });
});
