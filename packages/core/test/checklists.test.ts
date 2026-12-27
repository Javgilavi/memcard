import { libraryEntries, saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import seed from "../../catalogue/seed/games.json" with { type: "json" };
import {
  CHECKLIST_IDS,
  CHECKLISTS,
  isChecklistId,
  keepTicked,
  listChecklists,
  listPlayedAmong,
  logSave,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
beforeEach(() => resetDb(db));

describe("checklists", () => {
  it("only have curated games, each once, and as many as their address says", () => {
    const curated = new Set(seed.games.map((game) => game.slug));
    for (const id of CHECKLIST_IDS) {
      const list = CHECKLISTS[id];
      expect(
        list.filter((slug) => !curated.has(slug)),
        id,
      ).toEqual([]);
      expect(new Set(list).size, id).toBe(list.length);
      expect(list.length, id).toBe(Number.parseInt(id, 10));
    }
    expect(isChecklistId("100-games")).toBe(true);
    expect(isChecklistId("toString")).toBe(false);
  });

  it("come in their own order, without what isn't in the catalogue", async () => {
    const [first = "", second = "", , fourth = ""] = CHECKLISTS["100-games"];
    for (const slug of [fourth, "not-on-a-list", first, second]) await insertGame(db, { slug });
    const all = await listChecklists(db);
    expect(all.map(({ id }) => id)).toEqual(CHECKLIST_IDS);
    expect(all[0]?.games.map((game) => game.slug)).toEqual([first, second, fourth]);
    const [quiet, ...others] = await listChecklists(db, ["20-quiet-games"]);
    expect(quiet?.id).toBe("20-quiet-games");
    expect(others).toEqual([]);
  });
});

describe("keeping what was ticked", () => {
  it("puts the games in the library as finished, and leaves what they had played", async () => {
    const ana = await insertUser(db, { handle: "ana" });
    const [fresh, rated, playing, queued, wished] = await Promise.all(
      Array.from({ length: 5 }, () => insertGame(db)),
    );
    if (!fresh || !rated || !playing || !queued || !wished) throw new Error("No games");
    await logSave(db, ana.id, { gameId: rated.id, rating: 9 });
    await setStatus(db, ana.id, playing.id, "playing");
    await setStatus(db, ana.id, queued.id, "queued");
    await setStatus(db, ana.id, wished.id, "wishlist");

    const ids = [fresh, rated, playing, queued, wished].map((game) => game.id);
    const kept = await keepTicked(db, ana.id, [...ids, fresh.id]);
    expect(kept).toMatchObject({ saved: 3, alreadyThere: 3, unknown: 0 });

    const entries = await db
      .select({ gameId: libraryEntries.gameId, status: libraryEntries.status })
      .from(libraryEntries)
      .where(eq(libraryEntries.userId, ana.id));
    const status = Object.fromEntries(entries.map((entry) => [entry.gameId, entry.status]));
    expect(status[playing.id]).toBe("playing");
    for (const game of [fresh, queued, wished]) expect(status[game.id]).toBe("finished");
    const played = await listPlayedAmong(db, ana.id, ids);
    expect(played.size).toBe(5);
    expect(played.get(rated.id)).toBe(9);
    // Nobody says when it was, so it's no news of today.
    const mine = await db.select().from(saves).where(eq(saves.gameId, fresh.id));
    expect(mine).toHaveLength(1);
    expect(mine[0]?.finishedOn).toBeNull();
    expect(mine[0]?.importedAt).not.toBeNull();

    // Once more, as from another tab: nothing twice.
    expect(await keepTicked(db, ana.id, ids)).toMatchObject({ saved: 0, alreadyThere: 5 });
  });

  it("refuses what isn't a list of games, and ignores games that are gone", async () => {
    const ana = await insertUser(db, { handle: "ana" });
    const wished = await insertGame(db);
    await setStatus(db, ana.id, wished.id, "wishlist");
    await expect(keepTicked(db, ana.id, ["hades"])).rejects.toMatchObject({ code: "invalid" });
    const gone = "00000000-0000-4000-8000-000000000000";
    expect(await keepTicked(db, ana.id, [gone])).toMatchObject({ saved: 0, unknown: 1 });
    expect(await keepTicked(db, ana.id, [])).toMatchObject({ saved: 0 });
    const [entry] = await db.select().from(libraryEntries);
    expect(entry?.status).toBe("wishlist");
  });
});
