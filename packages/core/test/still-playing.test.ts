import { games, libraryEntries, saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addSession,
  answerStillPlaying,
  gameStandingStill,
  getStatus,
  logSave,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const TODAY = new Date().toISOString().slice(0, 10);
const daysAgo = (days: number) =>
  new Date(Date.parse(TODAY) - days * 86_400_000).toISOString().slice(0, 10);

/** A game marked as playing so many days ago, with sessions as many days ago. */
async function playing(userId: string, title: string, marked: number, sessions: number[] = []) {
  const game = await insertGame(db, { title });
  if (sessions.length > 0) {
    const save = await logSave(db, userId, { gameId: game.id, status: "playing" });
    for (const days of sessions)
      await addSession(db, userId, save.id, { playedOn: daysAgo(days), minutes: 60 });
  } else await setStatus(db, userId, game.id, "playing");
  await db
    .update(libraryEntries)
    .set({ updatedAt: new Date(`${daysAgo(marked)}T12:00:00Z`) })
    .where(and(eq(libraryEntries.userId, userId), eq(libraryEntries.gameId, game.id)));
  return game;
}

const asked = async (userId: string) => {
  const game = await gameStandingStill(db, userId, TODAY);
  return game && [game.title, game.lastPlayedOn];
};

describe("still playing?", () => {
  it("asks about the game that has stood still for the shortest time, from three weeks on", async () => {
    const ana = await insertUser(db);
    await playing(ana.id, "Played yesterday", 90, [50, 1]);
    await playing(ana.id, "Marked last week", 7, [80]);
    await playing(ana.id, "Almost", 20);
    expect(await asked(ana.id)).toBeNull();

    await playing(ana.id, "Long ago", 200, [190]);
    await playing(ana.id, "Never logged", 60);
    const recent = await playing(ana.id, "Three weeks", 40, [30, 21]);
    const paused = await playing(ana.id, "On pause", 30);
    await setStatus(db, ana.id, paused.id, "paused");
    expect(await asked(ana.id)).toEqual(["Three weeks", daysAgo(21)]);
    expect(await asked((await insertUser(db)).id)).toBeNull();

    // Still playing: it isn't asked again for a while, and the next one is.
    await answerStillPlaying(db, ana.id, recent.id, "playing");
    expect(await getStatus(db, ana.id, recent.id)).toBe("playing");
    expect(await asked(ana.id)).toEqual(["Never logged", null]);
  });

  it("dates a finished game on the last day it was played", async () => {
    const ana = await insertUser(db);
    const game = await playing(ana.id, "Hades", 45, [60, 40]);
    const answer = await answerStillPlaying(db, ana.id, game.id, "finished");
    expect(answer).toMatchObject({ finishedOn: daysAgo(40), save: { rating: null } });
    expect(answer.news).not.toBeNull();
    expect(await getStatus(db, ana.id, game.id)).toBe("finished");
    const plays = await db.select().from(saves).where(eq(saves.gameId, game.id));
    expect(plays.map((save) => save.finishedOn)).toEqual([daysAgo(40)]);
  });

  it("only changes the status when nobody knows when, or when it wasn't finished", async () => {
    const ana = await insertUser(db);
    const unknown = await playing(ana.id, "No sessions", 45);
    expect(await answerStillPlaying(db, ana.id, unknown.id, "finished")).toEqual({
      finishedOn: null,
      save: null,
      news: null,
    });
    expect(await getStatus(db, ana.id, unknown.id)).toBe("finished");

    const dropped = await playing(ana.id, "Dropped", 45, [40]);
    await answerStillPlaying(db, ana.id, dropped.id, "dropped");
    expect(await getStatus(db, ana.id, dropped.id)).toBe("dropped");
    const [save] = await db.select().from(saves).where(eq(saves.gameId, dropped.id));
    expect(save?.finishedOn).toBeNull();
  });

  it("looks at the playthrough in progress, not at one from before", async () => {
    const ana = await insertUser(db);
    const game = await insertGame(db, { title: "Again" });
    const first = await logSave(db, ana.id, { gameId: game.id, finishedOn: daysAgo(400) });
    await addSession(db, ana.id, first.id, { playedOn: daysAgo(401), minutes: 60 });
    await logSave(db, ana.id, { gameId: game.id, startedOn: daysAgo(70), status: "playing" });
    await db
      .update(libraryEntries)
      .set({ updatedAt: new Date(`${daysAgo(70)}T12:00:00Z`) })
      .where(eq(libraryEntries.gameId, game.id));
    expect(await asked(ana.id)).toEqual(["Again", daysAgo(70)]);
  });

  it("leaves alone what was answered in another tab", async () => {
    const ana = await insertUser(db);
    const game = await playing(ana.id, "Hades", 45, [40]);
    await answerStillPlaying(db, ana.id, game.id, "paused");
    await answerStillPlaying(db, ana.id, game.id, "finished");
    expect(await getStatus(db, ana.id, game.id)).toBe("paused");
    const [save] = await db.select().from(saves).innerJoin(games, eq(games.id, saves.gameId));
    expect(save?.saves.finishedOn).toBeNull();
  });
});
