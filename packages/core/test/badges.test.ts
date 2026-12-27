import {
  dailyChallenges,
  dailyProgress,
  gameSeries,
  gameTags,
  genres,
  notifications,
  playSessions,
  saves,
  series,
  tags,
  yearGoals,
} from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addSession,
  BADGES,
  countUnread,
  deleteSave,
  evaluateBadges,
  follow,
  getBadgeCounts,
  getBadges,
  likeReview,
  listInbox,
  logSave,
  markNotificationRead,
  recommendGame,
  setStatus,
  summarizeUnread,
  takeNameOff,
  tellBadges,
  tellBadgesEarnedMeanwhile,
  tellRecommenders,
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
  series: 0,
  dailyStreak: 0,
  dailyAces: 0,
  together: 0,
  matches: 0,
  goals: 0,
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
      ...zero,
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

  it("counts a series when every game of it that's out is finished, in any edition", async () => {
    const ana = await insertUser(db);
    const game = (overrides = {}) =>
      insertGame(db, { firstReleasedOn: "2015-05-05", ...overrides });
    const [one, two, three, extra, coming, undated] = await Promise.all([
      game(),
      game(),
      game(),
      game({ kind: "dlc" }),
      game({ firstReleasedOn: "2090-05-05" }),
      game({ firstReleasedOn: null }),
    ]);
    const remaster = await game({ kind: "remaster", parentGameId: three.id });
    const pair = [await game(), await game()];
    const made = await db
      .insert(series)
      .values([
        { slug: "trilogy", name: "Trilogy" },
        { slug: "pair", name: "Pair" },
      ])
      .returning();
    const inSeries = (place: number, ...games: { id: string }[]) =>
      db
        .insert(gameSeries)
        .values(games.map(({ id }) => ({ gameId: id, seriesId: made[place]!.id })));
    await inSeries(0, one, two, three, extra, coming, undated, remaster);
    await inSeries(1, ...pair);
    const count = async () => (await getBadgeCounts(db, ana.id)).series;

    // Two games aren't much of a series.
    for (const { id } of [...pair, one, two]) await setStatus(db, ana.id, id, "finished");
    expect(await count()).toBe(0);
    await setStatus(db, ana.id, remaster.id, "finished");
    expect(await count()).toBe(1);
    await inSeries(0, await game());
    expect(await count()).toBe(0);
  });

  it("counts daily puzzles in a row, and the ones solved at once on their day", async () => {
    const ana = await insertUser(db);
    const days = Array.from({ length: 9 }, (_, n) => `2026-11-${String(n + 10)}`);
    await db.insert(dailyChallenges).values(
      days.map((day) => ({
        day,
        kind: "wordle" as const,
        answer: "LEVEL",
        subject: "word" as const,
      })),
    );
    const played = (day: string, guesses: number, on = day) => ({
      day,
      userId: ana.id,
      guesses: Array.from({ length: guesses }, () => "LEVEL"),
      points: 70 - guesses * 10,
      completedAt: new Date(`${on}T20:00:00Z`),
    });
    await db.insert(dailyProgress).values([
      ...days.slice(0, 7).map((day) => played(day, 3)),
      // Later than its day: for the fun of it.
      played(days[7]!, 1, "2026-11-20"),
      played(days[8]!, 1),
    ]);
    expect(await getBadgeCounts(db, ana.id)).toMatchObject({ dailyStreak: 7, dailyAces: 1 });
    const earned = (await getBadges(db, ana.id)).filter((b) => b.earned).map((b) => b.id);
    expect(earned).toEqual(["daily-week", "daily-ace"]);
  });

  it("counts what they do with others", async () => {
    const [ana, ben] = [await insertUser(db), await insertUser(db)];
    const [game, other] = [await insertGame(db), await insertGame(db)];
    await follow(db, ben.id, ana.id);
    const save = await logSave(db, ana.id, { gameId: game.id, playedWith: [ben.id] });
    await logSave(db, ana.id, { gameId: game.id, isReplay: true, playedWith: [ben.id] });
    expect(await getBadgeCounts(db, ana.id)).toMatchObject({ together: 1, matches: 0 });
    await takeNameOff(db, ben.id, save.id);
    expect((await getBadgeCounts(db, ana.id)).together).toBe(1);

    await recommendGame(db, ana.id, { gameId: other.id, to: [ben.id], reason: "love" });
    expect((await getBadgeCounts(db, ana.id)).matches).toBe(0);
    await logSave(db, ben.id, { gameId: other.id });
    await tellRecommenders(db);
    expect((await getBadgeCounts(db, ana.id)).matches).toBe(1);
  });

  it("counts the years in which they finished as many as they wanted to", async () => {
    const ana = await insertUser(db);
    await db.insert(yearGoals).values([
      { userId: ana.id, year: 2026, target: 2 },
      { userId: ana.id, year: 2025, target: 1 },
      { userId: ana.id, year: 2024, target: 3 },
    ]);
    for (const finishedOn of ["2024-03-03", "2025-03-03", "2026-03-03", "2026-04-03"])
      await logSave(db, ana.id, { gameId: (await insertGame(db)).id, finishedOn });
    expect((await getBadgeCounts(db, ana.id)).goals).toBe(2);
  });

  it("is all zeroes for a new player", async () => {
    const user = await insertUser(db);
    expect(await getBadgeCounts(db, user.id)).toEqual(zero);
  });
});

describe("tellBadges", () => {
  const news = async (userId: string) =>
    (await listInbox(db, userId, { community: false })).filter(({ kind }) => kind === "badge");

  it("tells of each badge once, even when it's lost and earned again", async () => {
    const [ana, ben] = [await insertUser(db), await insertUser(db)];
    expect(await tellBadges(db, ana.id)).toEqual([]);
    const game = await insertGame(db);
    const save = await logSave(db, ana.id, { gameId: game.id });
    expect(await tellBadges(db, ana.id)).toEqual(["first-save"]);
    expect(await tellBadges(db, ana.id)).toEqual([]);
    expect(await news(ana.id)).toMatchObject([
      { kind: "badge", badges: ["first-save"], owner: ana.handle, read: false },
    ]);
    expect(await countUnread(db, ana.id, { community: false })).toBe(1);

    await deleteSave(db, ana.id, save.id);
    await logSave(db, ana.id, { gameId: game.id });
    await logSave(db, ana.id, { gameId: game.id, isReplay: true });
    expect(await tellBadges(db, ana.id)).toEqual(["replayer"]);
    expect(await news(ana.id)).toHaveLength(2);
    expect(await news(ben.id)).toEqual([]);
    const since = new Date(Date.now() - 60_000);
    expect(await summarizeUnread(db, ana.id, { since, community: false })).toMatchObject({
      badges: 2,
    });
  });

  it("tells of several earned at once as one, which is read at once", async () => {
    const ana = await insertUser(db);
    for (let n = 0; n < 10; n++)
      await logSave(db, ana.id, { gameId: (await insertGame(db)).id, finishedOn: "2026-03-03" });
    expect(await tellBadges(db, ana.id)).toHaveLength(2);
    const [together, ...others] = await news(ana.id);
    expect(together).toMatchObject({ badges: ["first-save", "finished-10"], read: false });
    expect(others).toEqual([]);
    expect(await countUnread(db, ana.id, { community: false })).toBe(1);
    await markNotificationRead(db, ana.id, together?.id ?? "");
    expect(await countUnread(db, ana.id, { community: false })).toBe(0);
  });

  it("tells whoever earned one without doing anything here", async () => {
    const [ana, ben, cleo] = [await insertUser(db), await insertUser(db), await insertUser(db)];
    const game = await insertGame(db);
    // Only looks at Ana, who synced, and at Ben, whom Cleo follows.
    for (const { id } of [ana, ben, cleo]) await logSave(db, id, { gameId: game.id });
    await follow(db, cleo.id, ben.id);
    expect(await tellBadgesEarnedMeanwhile(db, [ana.id], { deadline: Date.now() - 1 })).toBe(0);
    expect(await tellBadgesEarnedMeanwhile(db, [ana.id])).toBe(2);
    expect(await tellBadgesEarnedMeanwhile(db, [ana.id])).toBe(0);
    expect(await news(cleo.id)).toEqual([]);
  });

  it("tells once when two of them look at the same time, and leaves out ones it doesn't know", async () => {
    const ana = await insertUser(db);
    await logSave(db, ana.id, { gameId: (await insertGame(db)).id });
    const told = await Promise.all([tellBadges(db, ana.id), tellBadges(db, ana.id)]);
    expect(told.flat()).toEqual(["first-save"]);
    await db.insert(notifications).values({ userId: ana.id, kind: "badge", badge: "from-later" });
    expect(await news(ana.id)).toHaveLength(1);
  });
});
