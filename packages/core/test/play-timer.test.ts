import { connectedAccounts, playSessions, playtimeSnapshots, saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  blockUser,
  dropPlayTimer,
  exportAccountData,
  follow,
  friendsPlaying,
  getPlayingNow,
  getPlayTimer,
  getStatus,
  isTracked,
  listGamesToLog,
  logSave,
  savePlayTimer,
  setStatus,
  sharePlayTimer,
  startPlayTimer,
  wishFor,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);

/** The sessions of a game, with the times that only their player sees. */
const sessionsOf = (gameId: string) =>
  db
    .select({
      playedOn: playSessions.playedOn,
      minutes: playSessions.minutes,
      note: playSessions.note,
      startedAt: playSessions.startedAt,
      endedAt: playSessions.endedAt,
    })
    .from(playSessions)
    .innerJoin(saves, eq(saves.id, playSessions.saveId))
    .where(eq(saves.gameId, gameId));

async function connect(userId: string, provider: "steam" | "riot") {
  await db.insert(connectedAccounts).values({ userId, provider, externalId: "1", displayName: "" });
}

describe("the play timer", () => {
  it("runs on one game at a time, which is what they're playing now", async () => {
    const me = await insertUser(db);
    const zelda = await insertGame(db, { title: "Zelda" });
    const mario = await insertGame(db, { title: "Mario" });
    await wishFor(db, me.id, zelda.id, true);
    expect(await getPlayTimer(db, me.id)).toBeNull();

    const began = hoursAgo(1);
    await startPlayTimer(db, me.id, zelda.id, began);
    expect(await getPlayTimer(db, me.id)).toMatchObject({
      game: { title: "Zelda" },
      startedAt: began,
      forgotten: false,
      shared: true,
    });
    expect(await getStatus(db, me.id, zelda.id)).toBe("playing");

    // Pressed twice, it goes on; another game has to wait.
    await startPlayTimer(db, me.id, zelda.id);
    expect((await getPlayTimer(db, me.id))?.startedAt).toEqual(began);
    await expect(startPlayTimer(db, me.id, mario.id)).rejects.toMatchObject({
      code: "conflict",
      message: "You're still playing Zelda: stop it first",
    });
    expect(await getStatus(db, me.id, mario.id)).toBeNull();
    for (const nothing of [crypto.randomUUID(), "zelda"])
      await expect(startPlayTimer(db, me.id, nothing)).rejects.toMatchObject({
        code: "not_found",
      });

    // Thrown away, it leaves no session, and another game can start.
    await dropPlayTimer(db, me.id);
    expect(await getPlayTimer(db, me.id)).toBeNull();
    expect(await sessionsOf(zelda.id)).toEqual([]);
    await startPlayTimer(db, me.id, mario.id);
    expect((await getPlayTimer(db, me.id))?.game.title).toBe("Mario");
  });

  it("leaves a session with its hours, on the day it began where the player is", async () => {
    const me = await insertUser(db);
    const game = await insertGame(db);
    // Half past eleven at night in Madrid; it's over on the next day.
    const began = new Date("2026-12-20T22:30:00Z");
    const ended = new Date("2026-12-21T00:10:00Z");
    await startPlayTimer(db, me.id, game.id, began);
    const logged = await savePlayTimer(
      db,
      me.id,
      { minutes: 100, note: " The first dungeon ", timeZone: "Europe/Madrid" },
      ended,
    );
    expect(logged.started).toBe(true);
    expect(await sessionsOf(game.id)).toEqual([
      {
        playedOn: "2026-12-20",
        minutes: 100,
        note: "The first dungeon",
        startedAt: began,
        endedAt: ended,
      },
    ]);
    expect(await getPlayTimer(db, me.id)).toBeNull();
    // Two taps on Save: the second finds nothing to write down.
    await expect(savePlayTimer(db, me.id, { minutes: 100 })).rejects.toMatchObject({
      code: "not_found",
    });
    expect(await sessionsOf(game.id)).toHaveLength(1);
  });

  it("believes the player about how long it was", async () => {
    const me = await insertUser(db);
    const [early, late] = [await insertGame(db), await insertGame(db)];
    const now = new Date("2026-12-20T20:00:00Z");
    // They had been playing for a while before they pressed the button…
    await startPlayTimer(db, me.id, early.id, new Date("2026-12-20T19:30:00Z"));
    await savePlayTimer(db, me.id, { minutes: 120 }, now);
    expect(await sessionsOf(early.id)).toMatchObject([
      { minutes: 120, startedAt: new Date("2026-12-20T18:00:00Z"), endedAt: now },
    ]);
    // …or had stopped long before they remembered.
    const began = new Date("2026-12-20T09:00:00Z");
    await startPlayTimer(db, me.id, late.id, began);
    await savePlayTimer(db, me.id, { minutes: 60 }, now);
    expect(await sessionsOf(late.id)).toMatchObject([
      { minutes: 60, startedAt: began, endedAt: new Date("2026-12-20T10:00:00Z") },
    ]);

    await startPlayTimer(db, me.id, late.id);
    for (const minutes of [0, 1441, Number.NaN])
      await expect(savePlayTimer(db, me.id, { minutes })).rejects.toMatchObject({
        code: "invalid",
      });
    expect(await getPlayTimer(db, me.id)).not.toBeNull();
  });

  it("doesn't reopen a finished game until there's a session after it", async () => {
    const me = await insertUser(db);
    const game = await insertGame(db);
    await logSave(db, me.id, { gameId: game.id, status: "finished", finishedOn: "2020-03-01" });
    await startPlayTimer(db, me.id, game.id);
    expect(await getStatus(db, me.id, game.id)).toBe("finished");
    const { saveId, started } = await savePlayTimer(db, me.id, { minutes: 30 });
    expect(started).toBe(true);
    expect(await getStatus(db, me.id, game.id)).toBe("playing");
    const [replay] = await db.select().from(saves).where(eq(saves.id, saveId));
    expect(replay?.isReplay).toBe(true);
  });

  it("leaves alone what a connected account writes down by itself", async () => {
    const me = await insertUser(db);
    const other = await insertUser(db);
    const onSteam = await insertGame(db, { title: "Hades" });
    const league = await insertGame(db, { title: "League", slug: "league-of-legends" });
    const onConsole = await insertGame(db);
    await connect(me.id, "steam");
    await db.insert(playtimeSnapshots).values({
      userId: me.id,
      provider: "steam",
      externalGameId: "1145360",
      gameId: onSteam.id,
      minutesTotal: 90,
    });
    const tracked = (userId: string) =>
      Promise.all([onSteam, league, onConsole].map(({ id }) => isTracked(db, userId, id)));
    expect(await tracked(me.id)).toEqual([true, false, false]);
    await connect(me.id, "riot");
    expect(await tracked(me.id)).toEqual([true, true, false]);
    expect(await tracked(other.id)).toEqual([false, false, false]);

    await expect(startPlayTimer(db, me.id, onSteam.id)).rejects.toMatchObject({
      code: "conflict",
      message: "Your connected account already tells us when you play Hades",
    });
    expect(await getPlayTimer(db, me.id)).toBeNull();
    await setStatus(db, me.id, onSteam.id, "playing");
    await setStatus(db, me.id, onConsole.id, "playing");
    const toLog = await listGamesToLog(db, me.id);
    expect(Object.fromEntries(toLog.map((game) => [game.id, game.tracked]))).toEqual({
      [onSteam.id]: true,
      [onConsole.id]: false,
    });
  });

  it("notices a clock nobody stopped, and forgets it after three days", async () => {
    const me = await insertUser(db);
    const [one, two] = [await insertGame(db), await insertGame(db)];
    await startPlayTimer(db, me.id, one.id, hoursAgo(9));
    expect(await getPlayTimer(db, me.id)).toMatchObject({ forgotten: true });
    await expect(startPlayTimer(db, me.id, two.id)).rejects.toMatchObject({ code: "conflict" });

    await dropPlayTimer(db, me.id);
    await startPlayTimer(db, me.id, one.id, hoursAgo(73));
    expect(await getPlayTimer(db, me.id)).toBeNull();
    // Nothing has to be stopped first, not even for the same game.
    await startPlayTimer(db, me.id, one.id);
    expect(await getPlayTimer(db, me.id)).toMatchObject({ forgotten: false });
    await dropPlayTimer(db, me.id);
    await startPlayTimer(db, me.id, one.id, hoursAgo(73));
    await startPlayTimer(db, me.id, two.id);
    expect((await getPlayTimer(db, me.id))?.game.id).toBe(two.id);
  });

  it("is seen by the people they follow, while it runs and they want it seen", async () => {
    const ana = await insertUser(db, { name: "Ana" });
    const friend = await insertUser(db, { name: "Luis" });
    const fan = await insertUser(db);
    const [old, zelda] = [await insertGame(db), await insertGame(db)];
    await follow(db, friend.id, ana.id);
    await follow(db, fan.id, ana.id);
    await follow(db, ana.id, friend.id);
    await logSave(db, ana.id, { gameId: zelda.id, status: "finished", finishedOn: "2020-03-01" });
    await setStatus(db, ana.id, old.id, "playing");
    await startPlayTimer(db, ana.id, zelda.id, hoursAgo(2));

    // First the game she's at, even one she had finished.
    const seen = (id: string) => getPlayingNow(db, ana.id, id).then((game) => game?.id ?? null);
    const rows = async (viewerId: string) =>
      (await friendsPlaying(db, viewerId)).map(({ game, friends }) => [
        game.id,
        friends.map(({ name, live }) => [name, live ?? false]),
      ]);
    expect(await rows(friend.id)).toEqual([
      [zelda.id, [["Ana", true]]],
      [old.id, [["Ana", false]]],
    ]);
    expect(await seen(friend.id)).toBe(zelda.id);
    // Someone she doesn't follow only sees what's on her profile.
    expect(await rows(fan.id)).toEqual([[old.id, [["Ana", false]]]]);
    expect(await seen(fan.id)).toBeNull();
    // Previews of the site don't have the timers.
    expect(await friendsPlaying(db, friend.id, { safety: false })).toHaveLength(1);

    // Each game once, and each friend once under it.
    await setStatus(db, ana.id, zelda.id, "playing");
    const luisToo = await insertUser(db, { name: "Eva" });
    await follow(db, friend.id, luisToo.id);
    await setStatus(db, luisToo.id, zelda.id, "playing");
    expect((await rows(friend.id))[0]).toEqual([
      zelda.id,
      [
        ["Ana", true],
        ["Eva", false],
      ],
    ]);
    expect(await friendsPlaying(db, friend.id, { limit: 1 })).toHaveLength(1);

    await sharePlayTimer(db, ana.id, false);
    expect(await seen(friend.id)).toBeNull();
    // The next time too, until they change their mind.
    await dropPlayTimer(db, ana.id);
    await startPlayTimer(db, ana.id, zelda.id);
    expect(await getPlayTimer(db, ana.id)).toMatchObject({ shared: false });
    expect(await seen(friend.id)).toBeNull();
    await sharePlayTimer(db, ana.id, true);
    expect(await seen(friend.id)).toBe(zelda.id);

    await blockUser(db, friend.id, ana.id);
    expect(await seen(friend.id)).toBeNull();
    expect(await rows(friend.id)).toEqual([[zelda.id, [["Eva", false]]]]);
  });

  it("stops showing after eight hours: they probably forgot it", async () => {
    const ana = await insertUser(db);
    const friend = await insertUser(db);
    const game = await insertGame(db);
    await follow(db, ana.id, friend.id);
    await startPlayTimer(db, ana.id, game.id, hoursAgo(7.9));
    expect(await getPlayingNow(db, ana.id, friend.id)).toMatchObject({ id: game.id });
    await dropPlayTimer(db, ana.id);
    await startPlayTimer(db, ana.id, game.id, hoursAgo(8.1));
    expect(await getPlayingNow(db, ana.id, friend.id)).toBeNull();
  });

  it("comes with their data", async () => {
    const me = await insertUser(db);
    const game = await insertGame(db);
    expect((await exportAccountData(db, me.id)).playTimer).toBeNull();
    const began = hoursAgo(1);
    await startPlayTimer(db, me.id, game.id, began);
    expect((await exportAccountData(db, me.id)).playTimer).toEqual({
      game: game.slug,
      since: began,
      seenByPeopleYouFollow: true,
    });
  });
});
