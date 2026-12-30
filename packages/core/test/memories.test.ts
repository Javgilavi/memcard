import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { finishedOnThisDay, logSave } from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

async function finished(userId: string, title: string, finishedOn: string, rating?: number) {
  const game = await insertGame(db, { title });
  return logSave(db, userId, { gameId: game.id, finishedOn, rating });
}

describe("a game finished on this day of another year", () => {
  it("is the one they liked most, and says how long ago", async () => {
    const ana = await insertUser(db);
    const bob = await insertUser(db);
    const remember = async (today: string, whose = ana.id) => {
      const memory = await finishedOnThisDay(db, whose, today);
      return memory && [memory.game.title, memory.yearsAgo, memory.rating];
    };
    expect(await remember("2026-03-09")).toBeNull();

    await finished(ana.id, "Celeste", "2023-03-09", 9);
    await finished(ana.id, "Limbo", "2025-03-09", 7);
    await finished(ana.id, "Hades", "2025-03-10", 10);
    await finished(ana.id, "Journey", "2026-03-09", 10);
    await finished(bob.id, "Portal", "2020-03-09", 10);
    expect(await remember("2026-03-09")).toEqual(["Celeste", 3, 9]);
    expect(await remember("2026-03-09", bob.id)).toEqual(["Portal", 6, 10]);
    expect(await remember("2026-03-08")).toBeNull();

    // Without a rating it's remembered too, after the ones they rated.
    await finished(ana.id, "Gris", "2024-07-01");
    expect(await remember("2026-07-01")).toEqual(["Gris", 2, null]);
    await finished(ana.id, "Inside", "2020-07-01", 4);
    expect(await remember("2026-07-01")).toEqual(["Inside", 6, 4]);
  });

  it("isn't one that only says the year", async () => {
    const ana = await insertUser(db);
    await finished(ana.id, "Doom", "2020-01-01", 9);
    await finished(ana.id, "Quake", "2020-12-31", 9);
    await finished(ana.id, "Braid", "2024-02-29", 9);
    expect(await finishedOnThisDay(db, ana.id, "2026-01-01")).toBeNull();
    expect(await finishedOnThisDay(db, ana.id, "2026-12-31")).toBeNull();
    expect(await finishedOnThisDay(db, ana.id, "2025-02-28")).toBeNull();
    expect((await finishedOnThisDay(db, ana.id, "2028-02-29"))?.game.title).toBe("Braid");
  });
});
