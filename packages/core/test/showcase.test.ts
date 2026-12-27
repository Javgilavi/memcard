import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { addSession, getShowcase, logSave, rateGame } from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const cover = (title: string) => ({ title, coverUrl: `/covers/${title}.webp` });

describe("a player's picture on other sites", () => {
  it("shows what they played last, each game once, with its rating", async () => {
    const ana = await insertUser(db);
    const [old, twice, playing, bare, rated] = await Promise.all([
      insertGame(db, cover("Old")),
      insertGame(db, cover("Twice")),
      insertGame(db, cover("Playing")),
      insertGame(db, { title: "No cover", coverUrl: null }),
      insertGame(db, cover("Only rated")),
    ]);
    await logSave(db, ana.id, { gameId: old.id, finishedOn: "2026-02-01", rating: 6 });
    await logSave(db, ana.id, { gameId: twice.id, finishedOn: "2025-12-30", rating: 10 });
    await logSave(db, ana.id, { gameId: twice.id, finishedOn: "2026-03-01", rating: 8 });
    // Started long ago, and still played.
    const save = await logSave(db, ana.id, { gameId: playing.id, startedOn: "2025-01-01" });
    await addSession(db, ana.id, save.id, { playedOn: "2026-03-05", minutes: 30 });
    await logSave(db, ana.id, { gameId: bare.id, finishedOn: "2026-03-06" });
    // Played some time or other: after everything that has a day.
    await rateGame(db, ana.id, rated.id, 9, { played: true });

    const showcase = await getShowcase(db, ana.id, 2026);
    expect(showcase.latest.map(({ title, rating }) => [title, rating])).toEqual([
      ["Playing", null],
      ["Twice", 8],
      ["Old", 6],
      ["Only rated", 9],
    ]);
    expect(showcase).toMatchObject({ games: 5, finishedThisYear: 3 });
    expect((await getShowcase(db, ana.id, 2026, 2)).latest).toHaveLength(2);
  });

  it("has nothing to show for someone who just arrived, or who isn't them", async () => {
    const [ana, ben] = [await insertUser(db), await insertUser(db)];
    await logSave(db, ben.id, { gameId: (await insertGame(db, cover("Hades"))).id });
    expect(await getShowcase(db, ana.id, 2026)).toEqual({
      games: 0,
      finishedThisYear: 0,
      latest: [],
    });
  });
});
