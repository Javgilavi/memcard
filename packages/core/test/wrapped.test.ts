import { genres, platforms, saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addSession,
  blockUser,
  countUnread,
  follow,
  getYearInReview,
  getYearSummary,
  isWrappedYear,
  listFollowedYears,
  listInbox,
  listWrappedYears,
  logSave,
  markInboxRead,
  summarizeUnread,
  tellYearEnded,
  wrappedSeason,
  wrappedYearToShow,
  type YearInReview,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const titles = (games: { title: string }[]) => games.map((game) => game.title);

/** The year's games as the page groups them: by rating, and the rest. */
const byRating = ({ tiers, unrated }: YearInReview) => [
  ...tiers.map((tier) => [tier.rating, titles(tier.games)]),
  ["unrated", titles(unrated.games)],
];

async function genre(slug: string) {
  const [row] = await db.insert(genres).values({ slug, name: slug.toUpperCase() }).returning();
  return row!;
}

describe("getYearInReview", () => {
  it("sums up one year and leaves the others out", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    const rpg = await genre("rpg");
    const puzzle = await genre("puzzle");
    const [pc] = await db.insert(platforms).values({ slug: "pc", name: "PC" }).returning();
    const elden = await insertGame(db, { title: "Elden Ring", primaryGenreId: rpg.id });
    const tunic = await insertGame(db, { title: "Tunic", primaryGenreId: rpg.id });
    const baba = await insertGame(db, { title: "Baba Is You", primaryGenreId: puzzle.id });
    const old = await insertGame(db, { title: "Old Game" });

    const eldenSave = await logSave(db, user.id, {
      gameId: elden.id,
      finishedOn: "2025-03-10",
      rating: 9,
      platformId: pc!.id,
      review: { body: "Huge.", hasSpoilers: false },
    });
    await logSave(db, user.id, {
      gameId: tunic.id,
      finishedOn: "2025-03-20",
      rating: 10,
      platformId: pc!.id,
    });
    const babaSave = await logSave(db, user.id, {
      gameId: baba.id,
      status: "playing",
      startedOn: "2025-01-05",
    });
    await logSave(db, user.id, { gameId: old.id, finishedOn: "2024-12-31", rating: 10 });
    await logSave(db, other.id, { gameId: elden.id, finishedOn: "2025-05-01", rating: 2 });

    await addSession(db, user.id, eldenSave.id, { playedOn: "2025-03-01", minutes: 300 });
    await addSession(db, user.id, eldenSave.id, { playedOn: "2025-03-02", minutes: 240 });
    await addSession(db, user.id, babaSave.id, { playedOn: "2025-01-05", minutes: 60 });
    // A session from another year doesn't count.
    await addSession(db, user.id, eldenSave.id, { playedOn: "2024-12-30", minutes: 999 });

    const year = await getYearInReview(db, user.id, 2025);
    expect(year).toMatchObject({
      year: 2025,
      saves: 3,
      games: 3,
      finished: 2,
      reviews: 1,
      rated: 2,
      minutes: 600,
      topGenre: { slug: "rpg", count: 2 },
      topPlatform: { name: "PC", count: 2 },
    });
    expect(year.ratingAvg).toBeCloseTo(9.5);
    expect(year.byMonth).toEqual([1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(year.favourite?.title).toBe("Tunic");
    expect(year.mostPlayed).toMatchObject({ title: "Elden Ring", minutes: 540 });
    expect(year.firstGame?.title).toBe("Baba Is You");
    expect(byRating(year)).toEqual([
      [10, ["Tunic"]],
      [9, ["Elden Ring"]],
      ["unrated", ["Baba Is You"]],
    ]);
    // 2024: Old Game, and an evening with Elden Ring.
    expect(year.before).toMatchObject({ games: 2, finished: 1, minutes: 999 });
    const { covers } = await getYearSummary(db, user.id, 2025);
    expect(titles(covers)).toEqual(["Tunic", "Elden Ring", "Baba Is You"]);
    expect(await listWrappedYears(db, user.id)).toEqual([2025, 2024]);
    expect(await listWrappedYears(db, other.id)).toEqual([2025]);
  });

  it("counts imported, undated saves only in years they were played", async () => {
    const user = await insertUser(db);
    const rpg = await genre("rpg");
    const played = await insertGame(db, { title: "Played", primaryGenreId: rpg.id });
    const shelf = await insertGame(db, { title: "Never played", primaryGenreId: rpg.id });
    // What a Steam import writes: saves with no dates, logged when the account was connected.
    const [playedSave] = await db
      .insert(saves)
      .values({ userId: user.id, gameId: played.id, createdAt: new Date("2025-02-01") })
      .returning();
    await db
      .insert(saves)
      .values({ userId: user.id, gameId: shelf.id, createdAt: new Date("2025-02-01") });
    await addSession(db, user.id, playedSave!.id, { playedOn: "2025-06-10", minutes: 90 });

    const year = await getYearInReview(db, user.id, 2025);
    expect(year).toMatchObject({ saves: 1, games: 1, minutes: 90 });
    // June, when it was played, and not February too: that's only when it was logged.
    expect(year.byMonth).toEqual([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
    expect(byRating(year)).toEqual([["unrated", ["Played"]]]);
    expect(year.before).toBeNull();
    expect(await listWrappedYears(db, user.id)).toEqual([2025]);
  });

  it("counts a replayed game once for the main genre", async () => {
    const user = await insertUser(db);
    const rpg = await genre("rpg");
    const puzzle = await genre("puzzle");
    const loved = await insertGame(db, { title: "Loved", primaryGenreId: puzzle.id });
    const a = await insertGame(db, { title: "A", primaryGenreId: rpg.id });
    const b = await insertGame(db, { title: "B", primaryGenreId: rpg.id });
    for (const date of ["2025-01-10", "2025-05-10", "2025-09-10"]) {
      await logSave(db, user.id, { gameId: loved.id, finishedOn: date, isReplay: true });
    }
    await logSave(db, user.id, { gameId: a.id, finishedOn: "2025-02-01" });
    await logSave(db, user.id, { gameId: b.id, finishedOn: "2025-03-01" });
    const year = await getYearInReview(db, user.id, 2025);
    expect(year.topGenre).toMatchObject({ slug: "rpg", count: 2 });
    // Five saves, three games, all three finished: a replay is still one game.
    expect(year).toMatchObject({ saves: 5, games: 3, finished: 3 });
    expect(year.unrated.total).toBe(3);
  });

  it("counts a game played this year even if it was finished before", async () => {
    const user = await insertUser(db);
    const old = await insertGame(db, { title: "Old favourite" });
    const save = await logSave(db, user.id, {
      gameId: old.id,
      finishedOn: "2024-11-01",
      rating: 10,
    });
    await addSession(db, user.id, save.id, { playedOn: "2025-03-15", minutes: 300 });
    await addSession(db, user.id, save.id, { playedOn: "2025-07-02", minutes: 300 });

    const year = await getYearInReview(db, user.id, 2025);
    // Played in 2025, so it's one of 2025's games and its most-played, but not finished in 2025.
    expect(year).toMatchObject({ games: 1, finished: 0, minutes: 600 });
    expect(year.mostPlayed?.title).toBe("Old favourite");
    // Its 10 is a 2024 rating: not 2025's best, not in 2025's average, nor among its ratings.
    expect(year).toMatchObject({ favourite: null, rated: 0, ratingAvg: null });
    expect(byRating(year)).toEqual([["unrated", ["Old favourite"]]]);
    // Active in March and in July, not piled into its first month.
    expect(year.byMonth).toEqual([0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
    expect(await listWrappedYears(db, user.id, new Date("2026-10-14"))).toEqual([2025, 2024]);
  });

  it("puts a game played over New Year in both years", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db, { title: "Over New Year" });
    await logSave(db, user.id, {
      gameId: game.id,
      startedOn: "2024-12-20",
      finishedOn: "2025-01-05",
      rating: 8,
    });

    const before = await getYearInReview(db, user.id, 2024);
    expect(before).toMatchObject({ games: 1, finished: 0 });
    expect(before.byMonth[11]).toBe(1); // December, when it was started
    expect(before.firstGame?.title).toBe("Over New Year");
    const after = await getYearInReview(db, user.id, 2025);
    expect(after).toMatchObject({ games: 1, finished: 1 });
    expect(after.byMonth[0]).toBe(1); // January, when it was finished
    expect(await listWrappedYears(db, user.id, new Date("2026-10-14"))).toEqual([2025, 2024]);
  });

  it("names no main genre without a clear winner", async () => {
    const user = await insertUser(db);
    const rpg = await genre("rpg");
    const puzzle = await genre("puzzle");
    const a = await insertGame(db, { primaryGenreId: rpg.id });
    const b = await insertGame(db, { primaryGenreId: puzzle.id });
    await logSave(db, user.id, { gameId: a.id, finishedOn: "2025-01-01" });
    await logSave(db, user.id, { gameId: b.id, finishedOn: "2025-02-01" });
    expect((await getYearInReview(db, user.id, 2025)).topGenre).toBeNull();
  });

  it("never offers a year outside 2000 to now", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await logSave(db, user.id, { gameId: game.id, finishedOn: "1998-05-01" });
    await logSave(db, user.id, { gameId: game.id, finishedOn: "2024-05-01" });
    expect(await listWrappedYears(db, user.id, new Date("2026-10-14"))).toEqual([2024]);
  });

  it("gives the share card just the numbers and covers", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db, { title: "Solo" });
    await logSave(db, user.id, { gameId: game.id, finishedOn: "2025-04-01", rating: 7 });
    expect(await getYearSummary(db, user.id, 2025)).toMatchObject({
      saves: 1,
      games: 1,
      finished: 1,
      covers: [{ title: "Solo" }],
    });
  });

  it("is empty for a year with nothing in it", async () => {
    const user = await insertUser(db);
    const year = await getYearInReview(db, user.id, 2025);
    expect(year).toMatchObject({
      saves: 0,
      minutes: 0,
      favourite: null,
      mostPlayed: null,
      firstGame: null,
      topGenre: null,
      tiers: [],
      unrated: { total: 0, games: [] },
      before: null,
    });
    expect(year.byMonth).toHaveLength(12);
  });

  it("lists the years of the people a player follows, the most games first", async () => {
    const [me, ana, ben, blocked, quiet, stranger] = await Promise.all(
      ["me", "ana", "ben", "blocked", "quiet", "stranger"].map((handle) =>
        insertUser(db, { handle }),
      ),
    );
    const [first, second] = await Promise.all([insertGame(db), insertGame(db)]);
    for (const friend of [ana, ben, blocked, quiet]) await follow(db, me!.id, friend!.id);
    await logSave(db, ana!.id, { gameId: first.id, finishedOn: "2025-02-01" });
    await logSave(db, ana!.id, { gameId: first.id, finishedOn: "2025-08-01", isReplay: true });
    await logSave(db, ben!.id, { gameId: first.id, finishedOn: "2025-02-01" });
    await logSave(db, ben!.id, { gameId: second.id, startedOn: "2025-12-31" });
    await logSave(db, quiet!.id, { gameId: first.id, finishedOn: "2024-02-01" });
    for (const other of [blocked, stranger])
      await logSave(db, other!.id, { gameId: first.id, finishedOn: "2025-02-01" });
    await blockUser(db, blocked!.id, me!.id);

    const years = async (year: number, options = {}) =>
      (await listFollowedYears(db, me!.id, year, options)).map((row) => [
        row.user.handle,
        row.games,
      ]);
    expect(await years(2025)).toEqual([
      ["ben", 2],
      ["ana", 1],
    ]);
    expect(await years(2025, { limit: 1 })).toEqual([["ben", 2]]);
    expect(await years(2024)).toEqual([["quiet", 1]]);
    expect(await years(2023)).toEqual([]);
  });

  it("looks back on the year from December until the end of January", () => {
    expect(wrappedSeason("2026-11-30")).toBeNull();
    expect(wrappedSeason("2026-12-01")).toBe(2026);
    expect(wrappedSeason("2026-12-31")).toBe(2026);
    expect(wrappedSeason("2027-01-31")).toBe(2026);
    expect(wrappedSeason("2027-02-01")).toBeNull();
  });

  it("only offers sensible years", () => {
    const today = new Date("2026-10-14");
    expect(isWrappedYear(2026, today)).toBe(true);
    expect(isWrappedYear(2027, today)).toBe(false);
    expect(isWrappedYear(1999, today)).toBe(false);
    expect(isWrappedYear(2025.5, today)).toBe(false);
  });
});

describe("a year that ends", () => {
  /** Finishes so many games in a year. */
  async function finish(userId: string, year: number, games: number) {
    for (let day = 1; day <= games; day++) {
      const game = await insertGame(db);
      await logSave(db, userId, { gameId: game.id, finishedOn: `${year}-06-0${day}` });
    }
  }
  const inbox = (userId: string) => listInbox(db, userId, { community: false });

  it("tells whoever played enough in it, once, when it's over everywhere", async () => {
    const [ana, luis, eva] = [await insertUser(db), await insertUser(db), await insertUser(db)];
    await finish(ana.id, 2025, 3);
    await finish(luis.id, 2025, 2);
    await finish(eva.id, 2024, 4);

    expect(await tellYearEnded(db, new Date("2025-12-31T23:17:00Z"))).toBe(0);
    // Still the last evening of the year in Hawaii.
    expect(await tellYearEnded(db, new Date("2026-01-01T09:17:00Z"))).toBe(0);
    expect(await tellYearEnded(db, new Date("2026-01-01T10:17:00Z"))).toBe(1);
    expect(await tellYearEnded(db, new Date("2026-01-01T11:17:00Z"))).toBe(0);
    expect(await inbox(ana.id)).toEqual([
      expect.objectContaining({ kind: "year", year: 2025, owner: ana.handle, read: false }),
    ]);
    expect([await inbox(luis.id), await inbox(eva.id)]).toEqual([[], []]);
    expect(await countUnread(db, ana.id, { community: false })).toBe(1);
    const since = new Date("2025-12-29T00:00:00Z");
    expect(await summarizeUnread(db, ana.id, { since, community: false })).toMatchObject({
      years: 1,
      releases: 0,
    });

    // One more game of last year, logged days later, makes it a year. Weeks later it's no news.
    await finish(luis.id, 2025, 1);
    expect(await tellYearEnded(db, new Date("2026-01-05T08:17:00Z"))).toBe(1);
    expect(await inbox(luis.id)).toHaveLength(1);
    await finish(eva.id, 2025, 3);
    expect(await tellYearEnded(db, new Date("2026-01-16T08:17:00Z"))).toBe(0);
  });

  it("leaves one of these in the inbox, the last", async () => {
    const ana = await insertUser(db);
    await finish(ana.id, 2025, 3);
    await tellYearEnded(db, new Date("2026-01-01T10:17:00Z"));
    const [first] = await inbox(ana.id);
    await markInboxRead(db, ana.id, { own: [first!.id] });
    // Nothing in 2026 yet: what they read stays as it was.
    await tellYearEnded(db, new Date("2027-01-01T10:17:00Z"));
    expect(await inbox(ana.id)).toMatchObject([{ year: 2025, read: true }]);
    await finish(ana.id, 2026, 3);
    expect(await tellYearEnded(db, new Date("2027-01-02T10:17:00Z"))).toBe(1);
    expect(await inbox(ana.id)).toMatchObject([{ year: 2026, read: false }]);
  });

  it("opens the one that just ended in January, and the latest the rest of the year", () => {
    expect(wrappedYearToShow([2026, 2025], "2026-01-05")).toBe(2025);
    expect(wrappedYearToShow([2026, 2024], "2026-01-05")).toBe(2026);
    expect(wrappedYearToShow([2026, 2025], "2026-02-01")).toBe(2026);
    expect(wrappedYearToShow([2025, 2024], "2026-12-05")).toBe(2025);
    expect(wrappedYearToShow([], "2026-01-05")).toBeUndefined();
  });
});
