import {
  companies,
  connectedAccounts,
  gameCompanies,
  gameGenres,
  games,
  genres,
} from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  doneFirstSteps,
  ENOUGH_GAMES,
  follow,
  getFirstSteps,
  listStarters,
  logSave,
  rateGame,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const titles = (found: { title: string }[]) => found.map((game) => game.title);

/** A well-known game of some genres. */
async function known(
  title: string,
  kinds: string[] = [],
  overrides: Parameters<typeof insertGame>[1] = {},
) {
  const game = await insertGame(db, { title, popularity: 90, ...overrides });
  for (const slug of kinds) {
    const [genre] = await db
      .insert(genres)
      .values({ slug, name: slug })
      .onConflictDoUpdate({ target: genres.slug, set: { name: slug } })
      .returning();
    await db.insert(gameGenres).values({ gameId: game.id, genreId: genre!.id });
  }
  return game;
}

describe("first steps", () => {
  it("counts up to enough games and ratings, whoever they follow and what they connected", async () => {
    const ana = await insertUser(db);
    const luis = await insertUser(db);
    expect(await getFirstSteps(db, ana.id)).toEqual({
      games: 0,
      rated: 0,
      following: false,
      connected: false,
      queue: false,
    });

    const some = [];
    for (let i = 0; i < ENOUGH_GAMES + 2; i++) some.push(await insertGame(db));
    const [first, second, third, ...others] = some;
    // One they want isn't one they've played.
    await setStatus(db, ana.id, first!.id, "wishlist");
    // In the library and in the diary, twice: one game.
    await logSave(db, ana.id, { gameId: second!.id, status: "finished", rating: 8 });
    await logSave(db, ana.id, { gameId: second!.id, status: "finished", rating: 9 });
    await rateGame(db, ana.id, third!.id, 7, { played: true });
    expect(await getFirstSteps(db, ana.id)).toMatchObject({ games: 2, rated: 2 });

    for (const { id } of others) await rateGame(db, ana.id, id, 6, { played: true });
    await rateGame(db, ana.id, first!.id, 6, { played: true }).catch(() => {});
    const steps = await getFirstSteps(db, ana.id);
    expect(steps).toMatchObject({ games: ENOUGH_GAMES, rated: ENOUGH_GAMES });
    expect(doneFirstSteps(steps)).toBe(false);

    await follow(db, ana.id, luis.id);
    await db.insert(connectedAccounts).values({
      userId: ana.id,
      provider: "steam",
      externalId: "76561198000000000",
      displayName: "Ana",
    });
    expect(await getFirstSteps(db, ana.id)).toMatchObject({ following: true, connected: true });
    await setStatus(db, ana.id, first!.id, "queued");
    expect(await getFirstSteps(db, ana.id)).toMatchObject({ queue: true });
    // Nobody else's.
    expect(await getFirstSteps(db, luis.id)).toMatchObject({ games: 0, following: false });
  });

  it("are done without connecting anything, which not everyone can", () => {
    const steps = { games: ENOUGH_GAMES, rated: ENOUGH_GAMES, following: true };
    expect(doneFirstSteps(steps)).toBe(true);
    expect(doneFirstSteps({ ...steps, following: false })).toBe(false);
    expect(doneFirstSteps({ ...steps, rated: ENOUGH_GAMES - 1 })).toBe(false);
  });
});

describe("games to start from", () => {
  it("are well known, out, with a cover, and of every kind", async () => {
    const ana = await insertUser(db);
    await known("Shooter A", ["shooter"], { popularity: 100 });
    await known("Shooter B", ["shooter"], { popularity: 99 });
    await known("Shooter C", ["shooter"], { popularity: 98 });
    await known("Farm", ["simulator"], { popularity: 96 });
    await known("Puzzle", ["puzzle"], { popularity: 95 });
    await known("Hardly known", ["racing"], { popularity: 5 });
    await known("Next year", ["platform"], { popularity: 100, firstReleasedOn: "2199-01-01" });
    await known("No cover", ["platform"], { popularity: 100, coverUrl: null });

    // The best known first, but not three of a kind in a row while there are others.
    expect(titles(await listStarters(db, ana.id, { limit: 4 }))).toEqual([
      "Shooter A",
      "Farm",
      "Puzzle",
      "Shooter B",
    ]);
  });

  it("mixes studios too", async () => {
    const ana = await insertUser(db);
    const [studio] = await db.insert(companies).values({ slug: "one", name: "One" }).returning();
    for (const [title, popularity] of [
      ["First", 100],
      ["Second", 99],
      ["Third", 98],
    ] as const) {
      const game = await known(title, [], { popularity });
      if (title !== "Third")
        await db
          .insert(gameCompanies)
          .values({ gameId: game.id, companyId: studio!.id, role: "developer" });
    }
    expect(titles(await listStarters(db, ana.id))).toEqual(["First", "Third", "Second"]);
  });

  it("leave out what they have, in any edition, and what they've been shown", async () => {
    const ana = await insertUser(db);
    const [have, seen, picked, left] = [
      await known("Have"),
      await known("Seen"),
      await known("Picked"),
      await known("Left"),
    ];
    const edition = await known("Have: Deluxe", [], { kind: "remaster" });
    await db.update(games).set({ parentGameId: have.id }).where(eq(games.id, edition.id));
    await setStatus(db, ana.id, edition.id, "queued");
    const found = await listStarters(db, ana.id, { shown: [seen.id], chosen: [picked.id] });
    expect(titles(found)).toEqual([left.title]);
    // Someone else has none of them.
    const luis = await insertUser(db);
    expect(await listStarters(db, luis.id)).toHaveLength(4);
  });

  it("go on with games like the ones they chose, and others", async () => {
    const ana = await insertUser(db);
    const farm = await known("Farm", ["simulator", "indie"], { popularity: 100 });
    for (let i = 0; i < 6; i++) await known(`Shooter ${i}`, ["shooter"], { popularity: 99 });
    await known("Another farm", ["simulator", "indie"], { popularity: 70 });
    await known("One more farm", ["simulator"], { popularity: 60 });

    const next = titles(await listStarters(db, ana.id, { chosen: [farm.id], limit: 4 }));
    expect(next[0]).toBe("Another farm");
    expect(next[2]).toBe("One more farm");
    expect(next.filter((title) => title.startsWith("Shooter"))).toHaveLength(2);
    // A game that isn't one of the best known says what to look for just the same.
    const own = await known("My own farm", ["simulator"], { coverUrl: null });
    expect(titles(await listStarters(db, ana.id, { chosen: [own.id], limit: 6 }))).toContain(
      "One more farm",
    );
  });
});
