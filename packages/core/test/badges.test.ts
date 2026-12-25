import { gameTags, genres, playSessions, saves, tags } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addSession,
  BADGES,
  evaluateBadges,
  follow,
  getBadgeCounts,
  getBadges,
  likeReview,
  logSave,
  setStatus,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const zero = {
  saves: 0,
  reviews: 0,
  finished: 0,
  genres: 0,
  goty: 0,
  dayOne: 0,
  retro: 0,
  hours: 0,
  likesReceived: 0,
  followers: 0,
  replays: 0,
};

describe("evaluateBadges", () => {
  it("earns a badge at its target and shows progress below it", () => {
    const badges = evaluateBadges({ ...zero, finished: 12, reviews: 3 });
    const byId = Object.fromEntries(badges.map((b) => [b.id, b]));
    expect(byId["finished-10"]).toEqual({ id: "finished-10", earned: true, value: 10, target: 10 });
    expect(byId["finished-50"]).toEqual({
      id: "finished-50",
      earned: false,
      value: 12,
      target: 50,
    });
    expect(byId["first-review"]?.earned).toBe(true);
    expect(byId.critic).toMatchObject({ earned: false, value: 3, target: 25 });
    expect(badges).toHaveLength(BADGES.length);
  });

  it("starts with nothing", () => {
    expect(evaluateBadges(zero).some((b) => b.earned)).toBe(false);
  });
});

describe("getBadgeCounts", () => {
  it("counts what a player logged, and only theirs", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const [rpg, action] = await db
      .insert(genres)
      .values([
        { slug: "rpg", name: "RPG" },
        { slug: "action", name: "Action" },
      ])
      .returning();
    const fresh = await insertGame(db, {
      title: "Day one",
      firstReleasedOn: "2024-03-01",
      primaryGenreId: rpg!.id,
    });
    const old = await insertGame(db, {
      title: "Classic",
      firstReleasedOn: "1998-11-21",
      primaryGenreId: action!.id,
    });
    const winner = await insertGame(db, { title: "Winner", primaryGenreId: rpg!.id });
    const [goty] = await db
      .insert(tags)
      .values({ slug: "goty", name: "GOTY", category: "award" })
      .returning();
    await db.insert(gameTags).values({ gameId: winner.id, tagId: goty!.id });

    const first = await logSave(db, ana.id, {
      gameId: fresh.id,
      startedOn: "2024-03-04",
      finishedOn: "2024-03-20",
      rating: 9,
      review: { body: "Played it the week it came out.", hasSpoilers: false },
    });
    await logSave(db, ana.id, { gameId: old.id, finishedOn: "2024-06-01", isReplay: true });
    await logSave(db, ana.id, { gameId: winner.id, finishedOn: "2024-07-01" });
    await addSession(db, ana.id, first.id, { playedOn: "2024-03-05", minutes: 600 });
    await follow(db, ben.id, ana.id);
    await likeReview(db, ben.id, first.id);
    await logSave(db, ben.id, { gameId: old.id, finishedOn: "2024-01-01" });

    expect(await getBadgeCounts(db, ana.id)).toEqual({
      saves: 3,
      reviews: 1,
      finished: 3,
      genres: 2,
      goty: 1,
      dayOne: 1,
      retro: 1,
      hours: 10,
      likesReceived: 1,
      followers: 1,
      replays: 1,
    });
    const earned = (await getBadges(db, ana.id)).filter((b) => b.earned).map((b) => b.id);
    expect(earned).toEqual(["first-save", "first-review", "day-one", "time-traveller", "replayer"]);
  });

  it("keeps a finish when a replay sets the game back to playing", async () => {
    const ana = await insertUser(db);
    const game = await insertGame(db);
    await logSave(db, ana.id, { gameId: game.id, finishedOn: "2023-05-01" });
    await logSave(db, ana.id, { gameId: game.id, status: "playing", isReplay: true });
    // Marked finished without a save (a quick status change) counts too.
    const marked = await insertGame(db);
    await setStatus(db, ana.id, marked.id, "finished");
    expect(await getBadgeCounts(db, ana.id)).toMatchObject({ finished: 2, replays: 1 });
  });

  it("counts day one only in the first week, and never on a year-only release date", async () => {
    const ana = await insertUser(db);
    const day = async (released: string, startedOn: string) => {
      const game = await insertGame(db, { firstReleasedOn: released });
      await logSave(db, ana.id, { gameId: game.id, status: "playing", startedOn });
    };
    await day("2024-03-01", "2024-03-07"); // day 7 of the first week: counts
    await day("2024-03-01", "2024-03-08"); // a week later: too late
    await day("2024-03-01", "2024-02-28"); // a preview before release: no
    await day("2024-01-01", "2024-01-02"); // "2024" from Wikidata, stored as 1 January: no
    await day("2023-12-31", "2024-01-02"); // "2023" from Steam, stored as 31 December: no
    expect((await getBadgeCounts(db, ana.id)).dayOne).toBe(1);
  });

  it("dates time travel by the last time played, play sessions included", async () => {
    const ana = await insertUser(db);
    // Exactly 20 years later counts, a leap day included.
    const leap = await insertGame(db, { firstReleasedOn: "2004-02-29" });
    await logSave(db, ana.id, { gameId: leap.id, finishedOn: "2024-02-29" });
    // Synced from Steam: no dates on the save, only sessions.
    const synced = await insertGame(db, { firstReleasedOn: "1999-06-01" });
    const [save] = await db.insert(saves).values({ userId: ana.id, gameId: synced.id }).returning();
    await db.insert(playSessions).values({ saveId: save!.id, playedOn: "2025-01-10", minutes: 90 });
    // Just short of 20 years, and a typo far in the future: neither.
    const recent = await insertGame(db, { firstReleasedOn: "2005-03-02" });
    await logSave(db, ana.id, { gameId: recent.id, finishedOn: "2025-03-01" });
    const future = await insertGame(db, { firstReleasedOn: "2010-01-15" });
    await logSave(db, ana.id, { gameId: future.id, status: "playing", startedOn: "2204-03-01" });
    expect((await getBadgeCounts(db, ana.id)).retro).toBe(2);
  });

  it("is all zeroes for a new player", async () => {
    const user = await insertUser(db);
    expect(await getBadgeCounts(db, user.id)).toEqual(zero);
  });
});
