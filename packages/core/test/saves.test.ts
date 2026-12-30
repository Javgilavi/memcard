import { saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addSession,
  CoreError,
  countByStatus,
  deleteSave,
  deleteSession,
  getGameBySlug,
  getGameSlug,
  getGameStats,
  getSave,
  getStatus,
  listAwaitedReleases,
  listByStatus,
  listDiary,
  logSave,
  setStatus,
  updateSave,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

async function expectCoreError(promise: Promise<unknown>, code: CoreError["code"]) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(CoreError);
  expect((error as CoreError).code).toBe(code);
}

describe("logSave", () => {
  it("logs a play once when it's sent again, because the first answer never came", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    const today = new Date().toISOString().slice(0, 10);
    const play = {
      gameId: game.id,
      rating: 8,
      finishedOn: today,
      review: { body: "Loved it", hasSpoilers: false },
    };
    const log = (change = {}) => logSave(db, user.id, { ...play, ...change });
    const [first, second] = await Promise.all([log(), log()]);
    expect(second.id).toBe(first.id);
    // Friends hear about it once.
    expect([first.news, second.news].filter((news) => news.finished && news.reviewed)).toHaveLength(
      1,
    );
    expect((await getGameStats(db, game.id))?.reviewCount).toBe(1);

    // Anything else is another play: other words, other dates, a replay, no review.
    const others = [
      { review: { body: "Loved it more", hasSpoilers: false } },
      { finishedOn: "2020-05-01" },
      { isReplay: true },
      { review: null },
    ];
    const ids = [first.id];
    for (const change of others) ids.push((await log(change)).id);
    expect(new Set(ids).size).toBe(5);

    // Without a date or a rating, the same: and what they say about the game now, counts.
    const bare = await logSave(db, user.id, { gameId: game.id, status: "finished" });
    const again = await logSave(db, user.id, { gameId: game.id, status: "dropped" });
    expect(again.id).toBe(bare.id);
    expect(await getStatus(db, user.id, game.id)).toBe("dropped");

    // Later, it's a play like any other.
    await db
      .update(saves)
      .set({ createdAt: new Date(Date.now() - 10 * 60_000) })
      .where(eq(saves.id, first.id));
    expect((await log()).id).not.toBe(first.id);
  });

  it("creates the save, review and status, and updates game stats", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);

    const { id } = await logSave(db, user.id, {
      gameId: game.id,
      rating: 9,
      finishedOn: "2026-01-10",
      review: { body: "Loved it", hasSpoilers: true },
    });

    const save = await getSave(db, id);
    expect(save?.rating).toBe(9);
    expect(save?.review).toEqual({ body: "Loved it", hasSpoilers: true });
    expect(await getStatus(db, user.id, game.id)).toBe("finished");

    const detail = await getGameBySlug(db, game.slug);
    expect(detail?.stats?.ratingCount).toBe(1);
    expect(detail?.stats?.ratingAvg).toBe(9);
    expect(detail?.stats?.histogram[8]).toBe(1);
    expect(detail?.stats?.reviewCount).toBe(1);
    // From the review, the page of the game it's about.
    expect(await getGameSlug(db, { saveId: id })).toBe(game.slug);
  });

  it("rejects a finish date before the start date", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await expectCoreError(
      logSave(db, user.id, { gameId: game.id, startedOn: "2026-02-01", finishedOn: "2026-01-01" }),
      "invalid",
    );
  });

  it("rejects ratings outside 1–10", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await expectCoreError(logSave(db, user.id, { gameId: game.id, rating: 11 }), "invalid");
  });

  it("rejects an unknown game", async () => {
    const user = await insertUser(db);
    await expectCoreError(
      logSave(db, user.id, { gameId: "00000000-0000-4000-8000-000000000000" }),
      "not_found",
    );
  });
});

describe("updateSave and deleteSave", () => {
  it("only lets the owner change a save", async () => {
    const owner = await insertUser(db);
    const other = await insertUser(db);
    const game = await insertGame(db);
    const { id } = await logSave(db, owner.id, { gameId: game.id, rating: 6 });

    await expectCoreError(updateSave(db, other.id, id, { rating: 2 }), "forbidden");
    await expectCoreError(deleteSave(db, other.id, id), "forbidden");

    await updateSave(db, owner.id, id, { rating: 10, review: { body: "Grew on me" } });
    expect((await getSave(db, id))?.rating).toBe(10);
    expect((await getSave(db, id))?.review?.body).toBe("Grew on me");
  });

  it("removes the review when review is null and keeps it when omitted", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    const { id } = await logSave(db, user.id, { gameId: game.id, review: { body: "Hmm" } });

    await updateSave(db, user.id, id, { rating: 4 });
    expect((await getSave(db, id))?.review?.body).toBe("Hmm");

    await updateSave(db, user.id, id, { review: null });
    expect((await getSave(db, id))?.review).toBeNull();
  });

  it("validates merged dates against the stored ones", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    const { id } = await logSave(db, user.id, { gameId: game.id, startedOn: "2026-03-01" });
    await expectCoreError(updateSave(db, user.id, id, { finishedOn: "2026-02-01" }), "invalid");
  });

  it("recomputes stats after delete", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    const { id } = await logSave(db, user.id, { gameId: game.id, rating: 8 });
    await deleteSave(db, user.id, id);
    const detail = await getGameBySlug(db, game.slug);
    expect(detail?.stats?.ratingCount).toBe(0);
    expect(detail?.stats?.ratingAvg).toBeNull();
  });

  it("reads a game's current stats on their own, null before anyone logs it", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    expect(await getGameStats(db, game.id)).toBeNull();
    await logSave(db, user.id, { gameId: game.id, rating: 8 });
    expect(await getGameStats(db, game.id)).toMatchObject({
      saveCount: 1,
      ratingCount: 1,
      ratingAvg: 8,
    });
  });
});

describe("sessions", () => {
  it("adds and removes sessions for the owner only", async () => {
    const owner = await insertUser(db);
    const other = await insertUser(db);
    const game = await insertGame(db);
    const { id } = await logSave(db, owner.id, { gameId: game.id, status: "playing" });

    const session = await addSession(db, owner.id, id, {
      playedOn: "2026-03-02",
      minutes: 90,
      note: "Reached the second dungeon",
    });
    await expectCoreError(addSession(db, other.id, id, { playedOn: "2026-03-02" }), "forbidden");
    expect((await getSave(db, id))?.sessions).toHaveLength(1);

    await expectCoreError(deleteSession(db, other.id, session!.id), "forbidden");
    await deleteSession(db, owner.id, session!.id);
    expect((await getSave(db, id))?.sessions).toHaveLength(0);
  });
});

describe("library and diary", () => {
  it("lists the queue and clears a status", async () => {
    const user = await insertUser(db);
    const a = await insertGame(db, { title: "Alpha" });
    const b = await insertGame(db, { title: "Beta" });
    await setStatus(db, user.id, a.id, "queued");
    await setStatus(db, user.id, b.id, "queued");

    const byTitle = await listByStatus(db, user.id, "queued", { sort: "title" });
    expect(byTitle.map((g) => g.title)).toEqual(["Alpha", "Beta"]);

    await setStatus(db, user.id, a.id, null);
    expect(await listByStatus(db, user.id, "queued")).toHaveLength(1);
  });

  it("counts, pages and searches a library of any size", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    const titles = ["Pokémon Red", "Hollow Knight", "Portal", "Portal 2", "100% Orange"];
    for (const title of titles) {
      const game = await insertGame(db, { title });
      await setStatus(db, user.id, game.id, "finished");
      await setStatus(db, other.id, game.id, "queued");
    }
    const waiting = await insertGame(db, { title: "Silksong" });
    await setStatus(db, user.id, waiting.id, "wishlist");

    expect(await countByStatus(db, user.id)).toEqual({
      queued: 0,
      wishlist: 1,
      playing: 0,
      paused: 0,
      finished: 5,
      dropped: 0,
    });
    const page = (offset: number) =>
      listByStatus(db, user.id, "finished", { sort: "title", offset, limit: 2 });
    const pages = [...(await page(0)), ...(await page(2)), ...(await page(4))];
    expect(new Set(pages.map((g) => g.title))).toEqual(new Set(titles));
    const search = async (text: string) =>
      (await listByStatus(db, user.id, "finished", { search: text, sort: "title" })).map(
        (g) => g.title,
      );
    expect(await search("PORTAL")).toEqual(["Portal", "Portal 2"]);
    expect(await search("pokemon")).toEqual(["Pokémon Red"]);
    expect(await search("knight hollow")).toEqual(["Hollow Knight"]);
    expect(await search("silksong")).toEqual([]);
  });

  it("lists awaited games around their release, soonest first", async () => {
    const user = await insertUser(db);
    const add = async (
      title: string,
      firstReleasedOn: string | null,
      status: "wishlist" | "queued" | "finished",
    ) => {
      const game = await insertGame(db, { title, firstReleasedOn });
      await setStatus(db, user.id, game.id, status);
    };
    await add("Next month", "2027-01-20", "wishlist");
    await add("Just out", "2026-12-15", "queued");
    await add("Out long ago", "2026-11-01", "wishlist");
    await add("Next year", "2027-12-01", "wishlist");
    await add("Already played", "2026-12-20", "finished");
    await add("No date", null, "wishlist");
    await add("Some day in 2027", "2027-01-01", "wishlist");
    await add("Some day in 2026", "2026-12-31", "queued");

    const games = await listAwaitedReleases(db, user.id, "2026-12-22");
    expect(games.map((g) => g.title)).toEqual(["Just out", "Next month"]);
  });

  it("orders the diary by when the play happened", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await logSave(db, user.id, { gameId: game.id, finishedOn: "2025-05-01" });
    await logSave(db, user.id, { gameId: game.id, finishedOn: "2026-01-01", isReplay: true });

    const diary = await listDiary(db, user.id);
    expect(diary.map((d) => d.day)).toEqual(["2026-01-01", "2025-05-01"]);

    const older = await listDiary(db, user.id, { before: "2026-01-01" });
    expect(older).toHaveLength(1);
  });
});
