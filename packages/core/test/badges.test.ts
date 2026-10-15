import { gameTags, tags } from "@memcard/db/schema";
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
    const fresh = await insertGame(db, { title: "Day one", firstReleasedOn: "2024-03-01" });
    const old = await insertGame(db, { title: "Classic", firstReleasedOn: "1998-11-21" });
    const winner = await insertGame(db, { title: "Winner" });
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
      genres: expect.any(Number),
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

  it("is all zeroes for a new player", async () => {
    const user = await insertUser(db);
    expect(await getBadgeCounts(db, user.id)).toEqual(zero);
  });
});
