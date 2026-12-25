import { gameGenres, gameTags, genres, tags } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { isPickerMood, pickNextGame, setStatus } from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

async function tagged(gameId: string, slug: string) {
  const [tag] = await db
    .insert(tags)
    .values({ slug, name: slug, category: "setting" })
    .onConflictDoUpdate({ target: tags.slug, set: { name: slug } })
    .returning();
  await db.insert(gameTags).values({ gameId, tagId: tag!.id });
}

describe("pickNextGame", () => {
  it("picks from the queue and paused games only, and rerolls without repeats", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    const [a, b, c, d] = await Promise.all([
      insertGame(db, { title: "Queued A" }),
      insertGame(db, { title: "Paused B" }),
      insertGame(db, { title: "Finished C" }),
      insertGame(db, { title: "Wishlist D" }),
    ]);
    await setStatus(db, user.id, a!.id, "queued");
    await setStatus(db, user.id, b!.id, "paused");
    await setStatus(db, user.id, c!.id, "finished");
    await setStatus(db, user.id, d!.id, "wishlist");
    await setStatus(db, other.id, c!.id, "queued");

    const first = await pickNextGame(db, user.id, { random: () => 0 });
    expect(first).toMatchObject({ left: 2, total: 2 });
    const second = await pickNextGame(db, user.id, { skip: [first.game!.id], random: () => 0 });
    expect(second.left).toBe(1);
    expect(new Set([first.game!.title, second.game!.title])).toEqual(
      new Set(["Queued A", "Paused B"]),
    );
    expect(second.game!.status).toBe(second.game!.title === "Paused B" ? "paused" : "queued");

    // Everything seen: nothing left, but the queue is still there.
    const done = await pickNextGame(db, user.id, { skip: [a!.id, b!.id] });
    expect(done).toEqual({ game: null, left: 0, total: 2 });
  });

  it("doesn't offer a queued game that isn't out yet", async () => {
    const user = await insertUser(db);
    const out = await insertGame(db, { title: "Out", firstReleasedOn: "2024-05-05" });
    const toCome = await insertGame(db, { title: "To come", firstReleasedOn: "2999-05-05" });
    const demo = await insertGame(db, { title: "Paused demo", firstReleasedOn: "2999-06-06" });
    await setStatus(db, user.id, out.id, "queued");
    await setStatus(db, user.id, toCome.id, "queued");
    await setStatus(db, user.id, demo.id, "paused");

    const first = await pickNextGame(db, user.id, { random: () => 0 });
    const second = await pickNextGame(db, user.id, { skip: [first.game!.id], random: () => 0 });
    expect(first).toMatchObject({ left: 2, total: 2 });
    expect([first.game!.title, second.game!.title].sort()).toEqual(["Out", "Paused demo"]);
  });

  it("keeps to a mood, by tag or by genre", async () => {
    const user = await insertUser(db);
    const cozy = await insertGame(db, { title: "Cozy farm" });
    const scary = await insertGame(db, { title: "Scary house" });
    const puzzle = await insertGame(db, { title: "Puzzle box" });
    await tagged(cozy.id, "cozy");
    await tagged(scary.id, "horror");
    const [genre] = await db.insert(genres).values({ slug: "puzzle", name: "Puzzle" }).returning();
    await db.insert(gameGenres).values({ gameId: puzzle.id, genreId: genre!.id });
    for (const g of [cozy, scary, puzzle]) await setStatus(db, user.id, g.id, "queued");

    expect((await pickNextGame(db, user.id, { mood: "cozy" })).game?.title).toBe("Cozy farm");
    expect((await pickNextGame(db, user.id, { mood: "spooky" })).game?.title).toBe("Scary house");
    expect((await pickNextGame(db, user.id, { mood: "short" })).game?.title).toBe("Puzzle box");
    expect(await pickNextGame(db, user.id, { mood: "friends" })).toEqual({
      game: null,
      left: 0,
      total: 3,
    });
  });

  it("spreads its picks across the queue", async () => {
    const user = await insertUser(db);
    const queued = await Promise.all(Array.from({ length: 3 }, () => insertGame(db)));
    for (const g of queued) await setStatus(db, user.id, g.id, "queued");
    const picks = await Promise.all(
      [0, 0.4, 0.99].map((r) => pickNextGame(db, user.id, { random: () => r })),
    );
    expect(new Set(picks.map((p) => p.game?.id)).size).toBe(3);
  });

  it("knows its moods", () => {
    expect(isPickerMood("cozy")).toBe(true);
    expect(isPickerMood("toString")).toBe(false);
    expect(isPickerMood("nope")).toBe(false);
  });
});
