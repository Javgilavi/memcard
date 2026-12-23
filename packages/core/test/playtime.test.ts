import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  applyMatchDays,
  applyPlaytime,
  connectAccount,
  disconnectAccount,
  getImportedPlaytime,
  getStatus,
  getUserStats,
  groupMatchesByDay,
  listConnectedAccounts,
  listDiary,
  setAccountApiKey,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const day = (iso: string) => new Date(`${iso}T20:00:00Z`);

async function sessionsOf(userId: string) {
  const diary = await listDiary(db, userId);
  const { getSave } = await import("../src/index.ts");
  const all = [];
  for (const entry of diary) all.push(...((await getSave(db, entry.id))?.sessions ?? []));
  return all.sort((a, b) => a.playedOn.localeCompare(b.playedOn));
}

describe("connected accounts", () => {
  it("connects, refuses an account owned by someone else, and disconnects", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    await connectAccount(db, ana.id, { provider: "steam", externalId: "765", displayName: "ana" });
    await expect(
      connectAccount(db, ben.id, { provider: "steam", externalId: "765", displayName: "ben" }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(await listConnectedAccounts(db, ana.id)).toHaveLength(1);
    await disconnectAccount(db, ana.id, "steam");
    expect(await listConnectedAccounts(db, ana.id)).toHaveLength(0);
  });
});

describe("switching to another account", () => {
  it("forgets the old one's key and hours, but keeps them when it's the same one again", async () => {
    const ana = await insertUser(db);
    const game = await insertGame(db);
    const steam = { provider: "steam", displayName: "ana" } as const;
    await connectAccount(db, ana.id, { ...steam, externalId: "1" });
    await setAccountApiKey(db, ana.id, "steam", "sealed");
    const entry = { gameId: game.id, externalGameId: "9", lastPlayedAt: null };
    await applyPlaytime(db, ana.id, "steam", [{ ...entry, minutesTotal: 100 }]);

    await connectAccount(db, ana.id, { ...steam, externalId: "1" });
    expect((await listConnectedAccounts(db, ana.id))[0]?.hasApiKey).toBe(true);
    expect(await getImportedPlaytime(db, ana.id, game.id)).toBe(100);

    await connectAccount(db, ana.id, { ...steam, externalId: "2" });
    expect((await listConnectedAccounts(db, ana.id))[0]?.hasApiKey).toBe(false);
    await applyPlaytime(db, ana.id, "steam", [{ ...entry, minutesTotal: 5000 }]);
    expect(await sessionsOf(ana.id)).toHaveLength(0);
  });
});

describe("applyPlaytime (Steam totals)", () => {
  it("uses the first sync as a baseline and turns later increases into sessions", async () => {
    const user = await insertUser(db);
    const recent = await insertGame(db);
    const old = await insertGame(db);
    const now = day("2026-10-01");

    await applyPlaytime(
      db,
      user.id,
      "steam",
      [
        {
          gameId: recent.id,
          externalGameId: "1",
          minutesTotal: 600,
          lastPlayedAt: day("2026-09-30"),
        },
        {
          gameId: old.id,
          externalGameId: "2",
          minutesTotal: 3000,
          lastPlayedAt: day("2024-01-01"),
        },
      ],
      now,
    );
    expect(await getStatus(db, user.id, recent.id)).toBe("playing");
    expect(await getStatus(db, user.id, old.id)).toBe("paused");
    expect(await sessionsOf(user.id)).toHaveLength(0); // history before linking isn't attributed to days
    expect(await getImportedPlaytime(db, user.id, old.id)).toBe(3000);

    // Two syncs on the same day add up into one session.
    await applyPlaytime(db, user.id, "steam", [
      {
        gameId: recent.id,
        externalGameId: "1",
        minutesTotal: 690,
        lastPlayedAt: day("2026-10-01"),
      },
    ]);
    await applyPlaytime(db, user.id, "steam", [
      {
        gameId: recent.id,
        externalGameId: "1",
        minutesTotal: 720,
        lastPlayedAt: day("2026-10-01"),
      },
    ]);
    const sessions = await sessionsOf(user.id);
    expect(sessions.map((s) => [s.playedOn, s.minutes, s.source])).toEqual([
      ["2026-10-01", 120, "steam"],
    ]);

    // Hours = Steam lifetime totals (sessions are inside them, not counted twice).
    expect((await getUserStats(db, user.id)).totals.minutes).toBe(720 + 3000);
  });

  it("spreads more than a day of new playtime over the days before", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    const entry = { gameId: game.id, externalGameId: "9", lastPlayedAt: day("2026-10-01") };
    await applyPlaytime(db, user.id, "steam", [{ ...entry, minutesTotal: 10 }]);
    await applyPlaytime(db, user.id, "steam", [{ ...entry, minutesTotal: 10 + 1500 }]);
    const sessions = await sessionsOf(user.id);
    expect(sessions.map((s) => [s.playedOn, s.minutes])).toEqual([
      ["2026-09-30", 60],
      ["2026-10-01", 1440],
    ]);
  });

  it("never overrides a status the user chose, except to resume a paused game", async () => {
    const user = await insertUser(db);
    const finished = await insertGame(db);
    const paused = await insertGame(db);
    await setStatus(db, user.id, finished.id, "finished");
    await setStatus(db, user.id, paused.id, "paused");
    const base = { lastPlayedAt: day("2026-10-01") };
    await applyPlaytime(db, user.id, "steam", [
      { ...base, gameId: finished.id, externalGameId: "a", minutesTotal: 100 },
      { ...base, gameId: paused.id, externalGameId: "b", minutesTotal: 100 },
    ]);
    await applyPlaytime(db, user.id, "steam", [
      { ...base, gameId: finished.id, externalGameId: "a", minutesTotal: 160 },
      { ...base, gameId: paused.id, externalGameId: "b", minutesTotal: 160 },
    ]);
    expect(await getStatus(db, user.id, finished.id)).toBe("finished");
    expect(await getStatus(db, user.id, paused.id)).toBe("playing");
  });
});

describe("Riot match days", () => {
  it("groups matches per day and replaces the day on re-sync", async () => {
    const user = await insertUser(db);
    const lol = await insertGame(db, { title: "League of Legends" });
    const matches = [
      {
        startedAt: new Date("2026-09-30T18:00:00Z"),
        durationSeconds: 1800,
        win: true,
        champion: "Jinx",
      },
      {
        startedAt: new Date("2026-09-30T19:00:00Z"),
        durationSeconds: 1500,
        win: false,
        champion: "Ahri",
      },
      {
        startedAt: new Date("2026-10-01T18:00:00Z"),
        durationSeconds: 2100,
        win: true,
        champion: "Jinx",
      },
    ];
    const days = groupMatchesByDay(matches);
    expect(days.map((d) => [d.day, d.minutes, d.matches, d.wins])).toEqual([
      ["2026-09-30", 55, 2, 1],
      ["2026-10-01", 35, 1, 1],
    ]);
    await applyMatchDays(db, user.id, lol.id, days);
    await applyMatchDays(db, user.id, lol.id, days); // idempotent
    const sessions = await sessionsOf(user.id);
    expect(sessions.map((s) => [s.playedOn, s.minutes, s.note])).toEqual([
      ["2026-09-30", 55, "2 matches · 1 win · Jinx, Ahri"],
      ["2026-10-01", 35, "1 match · 1 win · Jinx"],
    ]);
    expect(await getStatus(db, user.id, lol.id)).toBe("playing");
  });
});
