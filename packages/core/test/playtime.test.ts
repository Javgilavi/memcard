import { playSessions, saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  applyMatchDays,
  applyPlaytime,
  claimStaleAccounts,
  connectAccount,
  disconnectAccount,
  follow,
  getImportedPlaytime,
  getPlayActivity,
  getPlayerToday,
  getPlayWeek,
  getSave,
  getStatus,
  getUserStats,
  groupMatchesByDay,
  listConnectedAccounts,
  listDiary,
  listFeed,
  listPlaySessions,
  logPlaySession,
  logSave,
  setAccountApiKey,
  setAccountTimeZone,
  setSessionNote,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const day = (iso: string) => new Date(`${iso}T20:00:00Z`);

async function sessionsOf(userId: string) {
  return (await listPlaySessions(db, userId, { viewerId: userId })).reverse();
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

describe("sessions from Steam, read every so often", () => {
  const at = (time: string) => new Date(`2026-10-01T${time}:00Z`);
  async function linked(timeZone?: string) {
    const user = await insertUser(db);
    await connectAccount(db, user.id, { provider: "steam", externalId: user.id, displayName: "x" });
    if (timeZone) await setAccountTimeZone(db, user.id, timeZone);
    return user;
  }
  const read = (
    userId: string,
    gameId: string | null,
    minutesTotal: number,
    now: Date,
    more: { recentMinutes?: number; lastPlayedAt?: Date } = {},
  ) =>
    applyPlaytime(
      db,
      userId,
      "steam",
      [{ gameId, externalGameId: "7", minutesTotal, lastPlayedAt: null, ...more }],
      now,
    );

  it("follows one evening as one session with its hours, and a later one as another", async () => {
    const user = await linked();
    const game = await insertGame(db);
    await read(user.id, game.id, 100, at("18:00"));
    await read(user.id, game.id, 125, at("19:00")); // 18:35–19:00
    await read(user.id, game.id, 185, at("20:00")); // still going
    await read(user.id, game.id, 185, at("21:00")); // stopped
    await read(user.id, game.id, 205, at("22:00")); // 21:40–22:00, after a long break
    expect(
      (await sessionsOf(user.id)).map((s) => [
        s.minutes,
        s.startedAt?.toISOString().slice(11, 16),
        s.endedAt?.toISOString().slice(11, 16),
      ]),
    ).toEqual([
      [85, "18:35", "20:00"],
      [20, "21:40", "22:00"],
    ]);
    const days = await getPlayActivity(db, user.id, "2026-09-01", "2026-10-02");
    expect([...days]).toEqual([{ day: "2026-10-01", minutes: 105, sessions: 2 }]);
  });

  it("counts a late night on the player's own day", async () => {
    const madrid = await linked("Europe/Madrid");
    const game = await insertGame(db);
    await read(madrid.id, game.id, 100, at("22:00"));
    await read(madrid.id, game.id, 130, at("23:00")); // 00:30 to 01:00 on the 2nd in Madrid
    expect((await sessionsOf(madrid.id)).map((s) => s.playedOn)).toEqual(["2026-10-02"]);
    expect(await setAccountTimeZone(db, madrid.id, "Not/AZone")).toBe(false);
  });

  it("gives just a day when the readings are far apart", async () => {
    const user = await linked();
    const game = await insertGame(db);
    await read(user.id, game.id, 100, new Date("2026-09-30T05:20:00Z"));
    await read(user.id, game.id, 160, at("05:20"));
    const [session] = await sessionsOf(user.id);
    expect([session?.playedOn, session?.minutes, session?.startedAt]).toEqual([
      "2026-09-30",
      60,
      null,
    ]);
  });

  it("records a new game's first play, but not the hours it already had", async () => {
    const user = await linked();
    const game = await insertGame(db);
    const old = await insertGame(db);
    await applyPlaytime(db, user.id, "steam", [], at("18:00"));
    await read(user.id, game.id, 40, at("19:00"), { recentMinutes: 40 });
    await applyPlaytime(
      db,
      user.id,
      "steam",
      [{ gameId: old.id, externalGameId: "8", minutesTotal: 9000, lastPlayedAt: null }],
      at("19:30"),
    );
    expect((await sessionsOf(user.id)).map((s) => [s.game.id, s.minutes])).toEqual([[game.id, 40]]);
    const [save] = (await listDiary(db, user.id)).filter((d) => d.game.id === game.id);
    expect(save?.startedOn).toBe("2026-10-01");
  });

  it("counts minutes once when two syncs run together, and ignores an older answer", async () => {
    const user = await linked();
    const game = await insertGame(db);
    await read(user.id, game.id, 100, at("18:00"));
    await Promise.all([
      read(user.id, game.id, 130, at("19:00")),
      read(user.id, game.id, 130, at("19:00")),
    ]);
    await read(user.id, game.id, 110, at("19:01"));
    await read(user.id, game.id, 130, at("19:02"));
    expect((await sessionsOf(user.id)).map((s) => s.minutes)).toEqual([30]);
  });

  it("keeps a game it can't name yet, and brings it in once it's in the catalogue", async () => {
    const user = await linked();
    await read(user.id, null, 100, at("18:00"));
    const game = await insertGame(db);
    await read(user.id, game.id, 100, at("19:00"));
    expect(await getStatus(db, user.id, game.id)).toBe("paused");
    await read(user.id, game.id, 130, at("20:00"));
    expect((await sessionsOf(user.id)).map((s) => s.minutes)).toEqual([30]);
  });

  it("keeps a whole library out of the diary and friends' feeds until it's played", async () => {
    const user = await linked();
    const friend = await insertUser(db);
    await follow(db, friend.id, user.id);
    const game = await insertGame(db);
    await read(user.id, game.id, 100, at("18:00"));
    expect(await getStatus(db, user.id, game.id)).toBe("paused");
    expect(await listDiary(db, user.id)).toEqual([]);
    expect(await listFeed(db, friend.id)).toEqual([]);
    await read(user.id, game.id, 130, at("19:00"));
    // On the day it was played, not the one the library came in.
    await db.update(saves).set({ createdAt: new Date("2026-09-01T12:00:00Z") });
    expect(await listDiary(db, user.id)).toMatchObject([{ day: "2026-10-01" }]);
  });

  it("shows the hours only to their player", async () => {
    const user = await linked();
    const game = await insertGame(db);
    await read(user.id, game.id, 100, at("18:00"));
    await read(user.id, game.id, 130, at("19:00"));
    const [mine] = await listPlaySessions(db, user.id, { viewerId: user.id });
    expect(mine?.startedAt).toBeInstanceOf(Date);
    for (const viewerId of [undefined, (await insertUser(db)).id]) {
      const [seen] = await listPlaySessions(db, user.id, { viewerId });
      expect(seen).toMatchObject({ minutes: 30, startedAt: null, endedAt: null });
      const save = await getSave(db, seen?.saveId as string, { viewerId });
      expect(save?.sessions[0]).toMatchObject({ minutes: 30, startedAt: null, endedAt: null });
      expect(JSON.stringify(save?.sessions)).not.toContain("18:30");
    }
  });

  it("removes what it brought in when asked, and nothing the player added to", async () => {
    const user = await linked();
    const [bare, played, rated] = [
      await insertGame(db),
      await insertGame(db),
      await insertGame(db),
    ];
    const manual = await logSave(db, user.id, { gameId: rated.id, rating: 8 });
    const library = (hours: number) =>
      [bare, played, rated].map((g, i) => ({
        gameId: g.id,
        externalGameId: String(i),
        minutesTotal: 100 + (i > 0 ? hours : 0),
        lastPlayedAt: null,
      }));
    await applyPlaytime(db, user.id, "steam", library(0), at("18:00"));
    await applyPlaytime(db, user.id, "steam", library(30), at("19:00"));
    expect(await sessionsOf(user.id)).toHaveLength(2);
    await disconnectAccount(db, user.id, "steam", { removeImported: true });
    expect(await sessionsOf(user.id)).toEqual([]);
    expect((await listDiary(db, user.id)).map((d) => d.id)).toEqual([manual.id]);
    expect(await getStatus(db, user.id, bare.id)).toBeNull();
    expect(await getStatus(db, user.id, played.id)).toBeNull();
  });

  it("hands out each account that's due once", async () => {
    const user = await linked();
    const later = new Date(Date.now() + 3_600_000);
    expect(await claimStaleAccounts(db, { userId: user.id })).toEqual([]); // connecting syncs it
    expect(await claimStaleAccounts(db, { now: later })).toHaveLength(1);
    expect(await claimStaleAccounts(db, { now: later })).toEqual([]);
  });

  it("keeps a player's note when the session grows, and only lets them write it", async () => {
    const user = await linked();
    const game = await insertGame(db);
    await read(user.id, game.id, 100, at("18:00"));
    await read(user.id, game.id, 125, at("19:00"));
    const [session] = await sessionsOf(user.id);
    const id = session?.id as string;
    await setSessionNote(db, user.id, id, "  Beat the first boss ");
    await read(user.id, game.id, 185, at("20:00"));
    expect(await sessionsOf(user.id)).toMatchObject([{ note: "Beat the first boss", minutes: 85 }]);

    const stranger = await insertUser(db);
    await expect(setSessionNote(db, stranger.id, id, "Hi")).rejects.toThrow();
    await setSessionNote(db, user.id, id, "");
    expect(await sessionsOf(user.id)).toMatchObject([{ note: "" }]);
    // Riot replaces its days whole, notes included.
    await db.update(playSessions).set({ source: "riot" }).where(eq(playSessions.id, id));
    await expect(setSessionNote(db, user.id, id, "Hi")).rejects.toThrow();
  });
});

describe("paging through someone's sessions", () => {
  it("doesn't take another player's session as a place to start, or order by hours for strangers", async () => {
    const user = await insertUser(db);
    const stranger = await insertUser(db);
    const game = await insertGame(db);
    const log = (userId: string) =>
      logPlaySession(db, userId, { gameId: game.id, playedOn: "2026-10-01", minutes: 30 });
    await log(user.id);
    await log(user.id);
    await log(stranger.id);
    const [last, first] = await listPlaySessions(db, user.id, { viewerId: user.id });
    // Played earlier than its order of arrival says.
    await db
      .update(playSessions)
      .set({ startedAt: new Date("2026-10-01T06:00:00Z") })
      .where(eq(playSessions.id, last?.id as string));
    const ids = async (viewerId: string, before?: string) =>
      (await listPlaySessions(db, user.id, { viewerId, before })).map((s) => s.id);
    expect(await ids(user.id)).toEqual([first?.id, last?.id]);
    expect(await ids(stranger.id)).toEqual([last?.id, first?.id]);
    expect(await ids(user.id, first?.id)).toEqual([last?.id]);
    expect(await ids(stranger.id, last?.id)).toEqual([first?.id]);

    const [theirs] = await listPlaySessions(db, stranger.id, {});
    expect(await ids(stranger.id, theirs?.id)).toEqual([]);
  });
});

describe("the player's week", () => {
  it("adds up this week by day and game, against the same days of last week", async () => {
    const user = await insertUser(db);
    const long = await insertGame(db);
    const short = await insertGame(db);
    const log = async (gameId: string, playedOn: string, minutes: number) =>
      logPlaySession(db, user.id, { gameId, playedOn, minutes });
    // 1 October 2026 is a Thursday.
    await log(long.id, "2026-09-28", 90);
    await log(short.id, "2026-09-28", 20);
    await log(long.id, "2026-10-01", 60);
    await log(short.id, "2026-09-24", 45);
    await log(short.id, "2026-09-26", 300); // later in last week than today is in this one
    const week = await getPlayWeek(db, user.id, new Date("2026-10-01T12:00Z"));
    expect(week.days.map((d) => d.minutes)).toEqual([110, 0, 0, 60, 0, 0, 0]);
    expect([week.minutes, week.sessions, week.lastWeekMinutes]).toEqual([170, 3, 45]);
    expect(week.games.map((g) => [g.id, g.minutes])).toEqual([
      [long.id, 150],
      [short.id, 20],
    ]);
  });
});

describe("syncs, disconnecting and what the player did", () => {
  const at = (time: string, day = "2026-10-05") => new Date(`${day}T${time}:00Z`);
  const connect = (userId: string, provider: "steam" | "riot", externalId: string) =>
    connectAccount(db, userId, { provider, externalId, displayName: externalId });
  const total = (gameId: string | null, minutesTotal: number, externalGameId = "1") => [
    { gameId, externalGameId, minutesTotal, lastPlayedAt: null },
  ];
  const sessions = (userId: string) => listPlaySessions(db, userId, { viewerId: userId });
  const match = (startedAt: Date, minutes = 30) => ({
    startedAt,
    durationSeconds: minutes * 60,
    win: true,
    champion: "Jinx",
  });

  it("keeps saves the player or a file made, and sessions with a note, when removing", async () => {
    const user = await insertUser(db);
    await connect(user.id, "steam", "s1");
    const [mine, file, noted, synced] = [
      await insertGame(db),
      await insertGame(db),
      await insertGame(db),
      await insertGame(db),
    ];
    // Logged here with only a start date, and brought in bare from another tracker.
    const own = await logSave(db, user.id, { gameId: mine.id, startedOn: "2026-10-05" });
    await db.insert(saves).values({ userId: user.id, gameId: file.id, importedAt: new Date() });
    await setStatus(db, user.id, mine.id, "playing");
    await setStatus(db, user.id, file.id, "paused");
    const library = (more: number) =>
      [mine, file, noted, synced].map((game, i) => ({
        gameId: game.id,
        externalGameId: String(i),
        minutesTotal: 100 + more,
        lastPlayedAt: null,
      }));
    await applyPlaytime(db, user.id, "steam", library(0), at("18:00"));
    await applyPlaytime(db, user.id, "steam", library(30), at("19:00"));
    const before = await sessions(user.id);
    const note = before.find((s) => s.game.id === noted.id)?.id as string;
    await setSessionNote(db, user.id, note, "Found the secret room");

    await disconnectAccount(db, user.id, "steam", { removeImported: true });
    expect((await sessions(user.id)).map((s) => s.note)).toEqual(["Found the secret room"]);
    // Not the diary: a bare save from a file isn't in it.
    const kept = await db.select().from(saves).where(eq(saves.userId, user.id));
    expect(kept.map((s) => s.gameId).sort()).toEqual([mine.id, file.id, noted.id].sort());
    expect(kept.some((s) => s.id === own.id)).toBe(true);
    expect(await getStatus(db, user.id, mine.id)).toBe("playing");
    expect(await getStatus(db, user.id, file.id)).toBe("playing"); // Played again since.
    expect(await getStatus(db, user.id, synced.id)).toBeNull();
  });

  it("writes nothing for an account that was disconnected or replaced meanwhile", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await applyPlaytime(db, user.id, "steam", total(game.id, 100), at("18:00"), "old");
    await connect(user.id, "steam", "new");
    await applyPlaytime(db, user.id, "steam", total(game.id, 100), at("18:00"), "old");
    const days = groupMatchesByDay([match(at("18:00"))]);
    expect(await applyMatchDays(db, user.id, game.id, days, { readFrom: "old" })).toBe(0);
    expect(await listDiary(db, user.id)).toEqual([]);
    expect(await getStatus(db, user.id, game.id)).toBeNull();
  });

  it("counts each match once when its day changes with the time zone", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await connect(user.id, "riot", "puuid");
    // 23:30 UTC, already the next day in Madrid; and one at noon.
    const matches = [match(at("23:30", "2026-10-04")), match(at("12:00", "2026-10-06"))];
    const sync = (timeZone: string | null) =>
      applyMatchDays(db, user.id, game.id, groupMatchesByDay(matches, timeZone), {
        partialDay: "2026-10-01",
      });
    await sync(null);
    await sync("Europe/Madrid");
    expect((await sessions(user.id)).map((s) => [s.playedOn, s.minutes])).toEqual([
      ["2026-10-06", 30],
      ["2026-10-05", 30],
    ]);
  });

  it("never shortens a day it read in part, and leaves a paused game paused without new matches", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await connect(user.id, "riot", "puuid");
    const all = [match(at("10:00")), match(at("12:00"))];
    await applyMatchDays(db, user.id, game.id, groupMatchesByDay(all));
    await setStatus(db, user.id, game.id, "paused");
    await applyMatchDays(db, user.id, game.id, groupMatchesByDay(all.slice(1)), {
      partialDay: "2026-10-05",
    });
    expect((await sessions(user.id)).map((s) => s.minutes)).toEqual([60]);
    expect(await getStatus(db, user.id, game.id)).toBe("paused");
    await applyMatchDays(db, user.id, game.id, groupMatchesByDay([...all, match(at("20:00"))]));
    expect((await sessions(user.id)).map((s) => s.minutes)).toEqual([90]);
    expect(await getStatus(db, user.id, game.id)).toBe("playing");
  });

  it("gives no hours to more play than fits since the last reading", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await connect(user.id, "steam", "s1");
    await applyPlaytime(db, user.id, "steam", total(game.id, 100), at("18:00"));
    await applyPlaytime(db, user.id, "steam", total(game.id, 500), at("19:00"));
    expect(await sessions(user.id)).toMatchObject([{ minutes: 400, startedAt: null }]);
  });

  it("leaves apps that aren't games out of the hours played", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await connect(user.id, "steam", "s1");
    await applyPlaytime(db, user.id, "steam", [
      ...total(game.id, 60, "1"),
      ...total(null, 90_000, "2"),
    ]);
    expect((await getUserStats(db, user.id)).totals.minutes).toBe(60);
  });

  it("knows the player's own day, and gives a second account the first one's time zone", async () => {
    const user = await insertUser(db);
    await connect(user.id, "steam", "s1");
    const sundayNight = new Date("2026-10-12T01:00Z"); // Monday in UTC, Sunday evening in New York
    expect(await getPlayerToday(db, user.id, sundayNight)).toBe("2026-10-12");
    await setAccountTimeZone(db, user.id, "America/New_York");
    expect(await getPlayerToday(db, user.id, sundayNight)).toBe("2026-10-11");
    expect((await getPlayWeek(db, user.id, sundayNight)).days[0]?.day).toBe("2026-10-05");
    await connect(user.id, "riot", "puuid");
    const zones = (await listConnectedAccounts(db, user.id)).map((a) => a.timeZone);
    expect(zones).toEqual(["America/New_York", "America/New_York"]);
  });
});
