import { gameGenres, gameLinks, gamePlatforms, genres, platforms, saves } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  AVATAR_PRESETS,
  addSession,
  avatarKeyPrefix,
  browseGames,
  CoreError,
  findPreset,
  follow,
  getFollowCounts,
  getGameBySlug,
  getUserCounts,
  getUserStats,
  groupFeed,
  isFollowing,
  isOwnUploadedAvatar,
  listBrowseFilters,
  listDiary,
  listFeed,
  listNewReleases,
  listTopRated,
  logSave,
  newAccountProfile,
  presetImage,
  presetSvg,
  searchGames,
  setAvatar,
  setStatus,
  startingAvatar,
  storeLinksFor,
  unfollow,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

async function tag(gameId: string, genreSlug: string, platformSlug?: string) {
  const [genre] = await db
    .insert(genres)
    .values({ slug: genreSlug, name: genreSlug })
    .onConflictDoUpdate({ target: genres.slug, set: { name: genreSlug } })
    .returning();
  await db.insert(gameGenres).values({ gameId, genreId: genre!.id });
  if (platformSlug) {
    const [platform] = await db
      .insert(platforms)
      .values({ slug: platformSlug, name: platformSlug })
      .onConflictDoUpdate({ target: platforms.slug, set: { name: platformSlug } })
      .returning();
    await db.insert(gamePlatforms).values({ gameId, platformId: platform!.id });
  }
}

describe("browseGames", () => {
  it("filters by genre and platform, and pages with nextOffset", async () => {
    const a = await insertGame(db, { title: "A", popularity: 30, firstReleasedOn: "2020-01-01" });
    const b = await insertGame(db, { title: "B", popularity: 20, firstReleasedOn: "2022-01-01" });
    const c = await insertGame(db, { title: "C", popularity: 10, firstReleasedOn: "2021-01-01" });
    await insertGame(db, { title: "DLC", kind: "dlc", popularity: 99 });
    await tag(a.id, "rpg", "switch");
    await tag(b.id, "rpg", "win");
    await tag(c.id, "puzzle", "switch");

    const first = await browseGames(db, { limit: 2 });
    expect(first.games.map((g) => g.title)).toEqual(["A", "B"]);
    expect(first.nextOffset).toBe(2);
    const second = await browseGames(db, { limit: 2, offset: 2 });
    expect(second.games.map((g) => g.title)).toEqual(["C"]);
    expect(second.nextOffset).toBeNull();

    expect((await browseGames(db, { genre: "rpg" })).games.map((g) => g.title)).toEqual(["A", "B"]);
    expect(
      (await browseGames(db, { platform: "switch", sort: "newest" })).games.map((g) => g.title),
    ).toEqual(["C", "A"]);

    const filters = await listBrowseFilters(db);
    expect(filters.genres.map((g) => [g.slug, g.count])).toEqual([
      ["rpg", 2],
      ["puzzle", 1],
    ]);
  });

  it("keeps unreleased games out of Newest and has Coming soon, soonest first", async () => {
    await insertGame(db, { title: "Old", popularity: 60, firstReleasedOn: "2015-01-01" });
    await insertGame(db, { title: "Older", popularity: 5, firstReleasedOn: "2014-01-01" });
    await insertGame(db, { title: "Later", popularity: 9, firstReleasedOn: "2999-02-01" });
    await insertGame(db, { title: "Sooner", popularity: 1, firstReleasedOn: "2999-01-15" });

    expect((await browseGames(db, { sort: "newest" })).games.map((g) => g.title)).toEqual([
      "Old",
      "Older",
    ]);
    expect((await browseGames(db, { sort: "upcoming" })).games.map((g) => g.title)).toEqual([
      "Sooner",
      "Later",
    ]);
  });

  it("doesn't take a game known only by its year for one that's out, nor for the first to come", async () => {
    const year = new Date().getUTCFullYear();
    await insertGame(db, { title: "Some day this year", firstReleasedOn: `${year}-01-01` });
    await insertGame(db, { title: "Last year", firstReleasedOn: `${year - 1}-01-01` });
    await insertGame(db, { title: "Late 2998", firstReleasedOn: "2998-11-30" });
    await insertGame(db, { title: "Some day in 2998", firstReleasedOn: "2998-01-01" });
    await insertGame(db, { title: "Some day in 2999", firstReleasedOn: "2999-12-31" });
    await insertGame(db, { title: "Early 2999", firstReleasedOn: "2999-01-15" });

    const newest = (await browseGames(db, { sort: "newest" })).games;
    expect(newest.map((g) => g.title)).toEqual(["Last year"]);
    expect((await listNewReleases(db)).map((g) => g.title)).toEqual(["Last year"]);
    const upcoming = (await browseGames(db, { sort: "upcoming" })).games;
    expect(upcoming.map((g) => g.title)).toEqual([
      "Late 2998",
      "Early 2999",
      "Some day in 2998",
      "Some day in 2999",
    ]);
  });

  it("leaves little-known games without cover art out of every list, but not out of search", async () => {
    const rpg = async (gameId: string) => tag(gameId, "rpg", "switch");
    const art = await insertGame(db, {
      title: "Quest With Art",
      popularity: 1,
      firstReleasedOn: "2020-01-01",
    });
    const bare = await insertGame(db, {
      title: "Quest Without Art",
      coverUrl: null,
      popularity: 35,
      firstReleasedOn: "2021-01-01",
    });
    await rpg(art.id);
    await rpg(bare.id);
    const user = await insertUser(db);
    const other = await insertUser(db);
    for (const u of [user, other]) {
      await logSave(db, u.id, { gameId: art.id, rating: 8 });
      await logSave(db, u.id, { gameId: bare.id, rating: 10 });
    }

    const titles = (list: { title: string }[]) => list.map((g) => g.title);
    for (const sort of ["popular", "newest", "rating", "title"] as const) {
      expect(titles((await browseGames(db, { sort })).games)).toEqual(["Quest With Art"]);
    }
    expect(titles((await browseGames(db, { genre: "rpg" })).games)).toEqual(["Quest With Art"]);
    // Searching for a title finds it with or without art (many console games have none),
    // games with art first even when the other is far more popular.
    expect(titles(await searchGames(db, "quest"))).toEqual(["Quest With Art", "Quest Without Art"]);
    expect(titles(await listNewReleases(db))).toEqual(["Quest With Art"]);
    expect(titles(await listTopRated(db))).toEqual(["Quest With Art"]);
    // Filter counts match what Browse shows.
    const filters = await listBrowseFilters(db);
    expect(filters.genres.find((g) => g.slug === "rpg")?.count).toBe(1);
    expect(filters.platforms.find((p) => p.slug === "switch")?.count).toBe(1);

    // A user's own diary still shows what they logged, art or not.
    expect(titles((await listDiary(db, user.id)).map((e) => e.game))).toEqual(
      expect.arrayContaining(["Quest With Art", "Quest Without Art"]),
    );
    // And the game page itself still opens.
    expect((await getGameBySlug(db, bare.slug))?.title).toBe("Quest Without Art");
  });

  it("lists famous games without cover art, and lets people filter by the consoles they were on", async () => {
    const famous = await insertGame(db, {
      title: "Blocks",
      coverUrl: null,
      popularity: 36,
      firstReleasedOn: "1989-06-14",
    });
    const bare = await insertGame(db, { title: "Blocks Clone", coverUrl: null, popularity: 35 });
    const art = await insertGame(db, { title: "Blocks Remade", popularity: 20 });
    await tag(famous.id, "puzzle", "gb");
    await tag(bare.id, "puzzle", "gb");

    const titles = (list: { title: string }[]) => list.map((g) => g.title);
    expect(titles((await browseGames(db, {})).games)).toEqual(["Blocks", "Blocks Remade"]);
    expect(titles((await browseGames(db, { platform: "gb" })).games)).toEqual(["Blocks"]);
    expect(titles(await listNewReleases(db))).toEqual(["Blocks"]);
    const filters = await listBrowseFilters(db);
    expect(filters.platforms.find((p) => p.slug === "gb")?.count).toBe(1);
    // Search leaves none out, and puts it with those that have art.
    expect(titles(await searchGames(db, "block"))).toEqual(["Blocks", art.title, "Blocks Clone"]);
  });

  it("rejects unknown sorts", async () => {
    await expect(browseGames(db, { sort: "random" as never })).rejects.toBeInstanceOf(CoreError);
  });
});

describe("store links", () => {
  it("uses exact links first and adds platform-matched searches", async () => {
    const game = await insertGame(db, { title: "Hades" });
    await tag(game.id, "rpg", "win");
    await tag(game.id, "action", "switch");
    await db.insert(gameLinks).values({
      gameId: game.id,
      kind: "steam",
      url: "https://store.steampowered.com/app/1145360/",
    });
    const detail = await getGameBySlug(db, game.slug);
    const links = storeLinksFor(detail!);
    expect(links.map((l) => [l.store, l.exact])).toEqual([
      ["steam", true],
      ["epic", false],
      ["nintendo", false],
    ]);
    expect(links[1]?.url).toContain("q=Hades");
  });
});

describe("follows and feed", () => {
  it("follows, counts, unfollows, and refuses self-follows", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    await follow(db, ana.id, ben.id);
    await follow(db, ana.id, ben.id); // idempotent
    expect(await isFollowing(db, ana.id, ben.id)).toBe(true);
    expect(await getFollowCounts(db, ben.id)).toEqual({ followers: 1, following: 0 });
    await expect(follow(db, ana.id, ana.id)).rejects.toMatchObject({ code: "invalid" });
    await unfollow(db, ana.id, ben.id);
    expect(await isFollowing(db, ana.id, ben.id)).toBe(false);
  });

  it("shows saves from followed people only, newest first", async () => {
    const me = await insertUser(db);
    const friend = await insertUser(db);
    const stranger = await insertUser(db);
    const game = await insertGame(db);
    await follow(db, me.id, friend.id);
    await logSave(db, friend.id, { gameId: game.id, rating: 8, review: { body: "Great" } });
    await logSave(db, stranger.id, { gameId: game.id, rating: 2 });
    await logSave(db, friend.id, { gameId: game.id, rating: 6, isReplay: true });

    const feed = await listFeed(db, me.id);
    expect(feed.map((f) => [f.author.id, f.rating])).toEqual([
      [friend.id, 6],
      [friend.id, 8],
    ]);
    expect(feed[1]?.review?.body).toBe("Great");
    expect(await listFeed(db, me.id, { before: feed[0]!.createdAt })).toHaveLength(1);
    const older = await listFeed(db, me.id, { after: feed[0]!.saveId });
    expect(older.map((f) => f.saveId)).toEqual([feed[1]!.saveId]);
    expect(await listFeed(db, me.id, { after: feed[1]!.saveId })).toEqual([]);
    // The save a page ended on is gone: start again instead of ending early.
    expect(await listFeed(db, me.id, { after: crypto.randomUUID() })).toHaveLength(2);
  });

  it("puts what someone logged on one day together, and leaves reviews to be read", async () => {
    const me = await insertUser(db);
    const ana = await insertUser(db, { handle: "ana" });
    const ben = await insertUser(db, { handle: "ben" });
    for (const friend of [ana, ben]) await follow(db, me.id, friend.id);
    const logged = async (who: typeof ana, title: string, at: string, review?: string) => {
      const game = await insertGame(db, { title });
      const save = await logSave(db, who.id, {
        gameId: game.id,
        review: review ? { body: review } : undefined,
      });
      await db
        .update(saves)
        .set({ createdAt: new Date(at) })
        .where(eq(saves.id, save.id));
    };
    expect(groupFeed(await listFeed(db, me.id))).toEqual([]);
    await logged(ana, "Before midnight", "2026-03-01T23:59:00Z");
    await logged(ana, "First", "2026-03-02T00:01:00Z");
    await logged(ben, "Ben's", "2026-03-02T09:00:00Z");
    await logged(ana, "Reviewed", "2026-03-02T10:00:00Z", "Worth it.");
    await logged(ana, "Second", "2026-03-02T11:00:00Z");
    await logged(ben, "Ben's other", "2026-03-02T12:00:00Z");
    await logged(ana, "Third", "2026-03-02T13:00:00Z");

    const groups = groupFeed(await listFeed(db, me.id));
    expect(groups.map((items) => items.map(({ game }) => game.title))).toEqual([
      ["Third", "Second", "First"],
      ["Ben's other", "Ben's"],
      ["Reviewed"],
      ["Before midnight"],
    ]);
  });
});

describe("avatars", () => {
  const upload = (userId: string, hex = "0123456789ab") =>
    `/media/avatars/${avatarKeyPrefix(userId)}-${hex}.webp`;

  it("accepts presets, the user's own uploads and null, and nothing else", async () => {
    const user = await insertUser(db);
    await setAvatar(db, user.id, presetImage("slime"));
    await setAvatar(db, user.id, upload(user.id));
    await setAvatar(db, user.id, null);
    await expect(setAvatar(db, user.id, presetImage("nope"))).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(setAvatar(db, user.id, "https://evil.example/x.png")).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(setAvatar(db, user.id, "/media/avatars/../../x.webp")).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("refuses someone else's upload, so it can't be taken over and then deleted", async () => {
    const owner = await insertUser(db, { id: "abc" });
    const lookalike = await insertUser(db, { id: "ab" });
    await setAvatar(db, owner.id, upload(owner.id));
    await expect(setAvatar(db, lookalike.id, upload(owner.id))).rejects.toMatchObject({
      code: "invalid",
    });
    expect(isOwnUploadedAvatar(upload(owner.id), owner.id)).toBe(true);
    expect(isOwnUploadedAvatar(upload(owner.id), lookalike.id)).toBe(false);
    expect(isOwnUploadedAvatar(`/media/avatars/abc-0123456789ab.png`, owner.id)).toBe(false);
  });
});

describe("newAccountProfile", () => {
  it("trims the name to the profile limit, never falling back to the email", () => {
    expect(newAccountProfile({ name: ` ${"N".repeat(5000)} ` }).name).toBe("N".repeat(50));
    expect(newAccountProfile({ name: "  " }).name).toBe("Player");
  });

  it("starts every account with an avatar of its own", () => {
    const handles = Array.from({ length: 60 }, (_, i) => `player${i}`);
    const images = handles.map(startingAvatar);
    expect(images.every((image) => findPreset(image))).toBe(true);
    expect(new Set(images).size).toBeGreaterThan(12);
    expect(startingAvatar("ana")).toBe(startingAvatar("ana"));
  });

  it("draws every avatar whole: 16 rows, and a colour for each pixel", () => {
    for (const preset of AVATAR_PRESETS) {
      expect(preset.rows).toHaveLength(16);
      expect(preset.rows.every((row) => row.length === 8 || row.length === 16)).toBe(true);
      expect(presetSvg(preset)).not.toContain("undefined");
    }
  });

  it("keeps presets and Google or Discord pictures, and drops any other address", () => {
    const image = (value: string) => newAccountProfile({ name: "A", image: value }).image;
    expect(image(presetImage("slime"))).toBe(presetImage("slime"));
    expect(image("https://lh3.googleusercontent.com/a/photo")).toBe(
      "https://lh3.googleusercontent.com/a/photo",
    );
    expect(image("https://cdn.discordapp.com/avatars/1/2.png")).toBe(
      "https://cdn.discordapp.com/avatars/1/2.png",
    );
    expect(image("https://evil.example/track.png")).toBeNull();
    expect(image("http://lh3.googleusercontent.com/a/photo")).toBeNull();
    expect(image("javascript:alert(1)")).toBeNull();
    expect(image("/media/avatars/someone-0123456789ab.webp")).toBeNull();
  });
});

describe("getUserCounts", () => {
  it("counts saves, finishes this year, the queue and reviews in one go", async () => {
    const user = await insertUser(db);
    const [a, b, c] = [await insertGame(db), await insertGame(db), await insertGame(db)];
    const thisYear = `${new Date().getUTCFullYear()}-01-02`;
    await logSave(db, user.id, { gameId: a.id, finishedOn: thisYear, review: { body: "Great" } });
    await logSave(db, user.id, { gameId: b.id, finishedOn: "2001-05-05" });
    await setStatus(db, user.id, c.id, "queued");
    expect(await getUserCounts(db, user.id)).toEqual({
      saves: 2,
      finishedThisYear: 1,
      queued: 1,
      reviews: 1,
    });
    expect(await getUserCounts(db, "nobody")).toEqual({
      saves: 0,
      finishedThisYear: 0,
      queued: 0,
      reviews: 0,
    });
  });
});

describe("getUserStats", () => {
  it("totals saves, hours and ratings, and groups by year and genre", async () => {
    const user = await insertUser(db);
    const a = await insertGame(db);
    const b = await insertGame(db);
    await tag(a.id, "rpg");
    await tag(b.id, "rpg");
    await tag(b.id, "indie");
    const s1 = await logSave(db, user.id, { gameId: a.id, finishedOn: "2024-05-01", rating: 8 });
    await logSave(db, user.id, { gameId: b.id, finishedOn: "2025-02-01", rating: 10 });
    await addSession(db, user.id, s1.id, { playedOn: "2024-04-30", minutes: 90 });

    const stats = await getUserStats(db, user.id);
    expect(stats.totals).toMatchObject({
      saves: 2,
      games: 2,
      finished: 2,
      rated: 2,
      ratingAvg: 9,
      minutes: 90,
    });
    expect(stats.byYear).toEqual([
      { year: 2024, count: 1 },
      { year: 2025, count: 1 },
    ]);
    expect(stats.byGenre[0]).toEqual({ name: "rpg", count: 2 });
    expect(stats.histogram[7]).toBe(1);
    expect(stats.histogram[9]).toBe(1);
  });
});

describe("genre colours and awards on cards", () => {
  it("returns the main genre and award year, and filters by label", async () => {
    const { tags, gameTags, games: gamesTable } = await import("@memcard/db/schema");
    const winner = await insertGame(db, { title: "Winner", popularity: 10 });
    const other = await insertGame(db, { title: "Other", popularity: 5 });
    await tag(winner.id, "role-playing-rpg");
    const [rpg] = await db.select().from(genres).where(eq(genres.slug, "role-playing-rpg"));
    await db
      .update(gamesTable)
      .set({ primaryGenreId: rpg!.id })
      .where(eq(gamesTable.id, winner.id));
    const [goty] = await db
      .insert(tags)
      .values({ slug: "goty", name: "Game of the Year", category: "award" })
      .returning();
    const [fp] = await db
      .insert(tags)
      .values({ slug: "first-person", name: "First-person", category: "perspective" })
      .returning();
    await db.insert(gameTags).values([
      { gameId: winner.id, tagId: goty!.id },
      { gameId: other.id, tagId: fp!.id },
    ]);

    const all = await browseGames(db);
    expect(all.games.find((g) => g.title === "Winner")).toMatchObject({
      primaryGenre: "role-playing-rpg",
      goty: true,
    });
    expect(all.games.find((g) => g.title === "Other")).toMatchObject({
      primaryGenre: null,
      goty: false,
    });

    expect((await browseGames(db, { tag: "first-person" })).games.map((g) => g.title)).toEqual([
      "Other",
    ]);
    const filters = await listBrowseFilters(db);
    expect(filters.tags.map((t) => [t.slug, t.category, t.count])).toEqual([
      ["first-person", "perspective", 1],
      ["goty", "award", 1],
    ]);

    // Search has no joins, the case where an unqualified game id once broke the award flag.
    expect((await searchGames(db, "winner"))[0]).toMatchObject({ title: "Winner", goty: true });
    expect((await searchGames(db, "other"))[0]).toMatchObject({ title: "Other", goty: false });

    const detail = await getGameBySlug(db, winner.slug);
    expect(detail).toMatchObject({ primaryGenre: "role-playing-rpg", goty: true });
    expect(detail?.tags.map((t) => t.slug)).toEqual(["goty"]);
  });

  it("treats per-year award labels from before migration 0007 as the one label", async () => {
    const { tags, gameTags } = await import("@memcard/db/schema");
    const a = await insertGame(db, { title: "Winner Old", popularity: 3 });
    const b = await insertGame(db, { title: "Winner New", popularity: 2 });
    const plain = await insertGame(db, { title: "Plain", popularity: 1 });
    const yearly = await db
      .insert(tags)
      .values([
        { slug: "goty-2015", name: "Game of the Year 2015", category: "award" },
        { slug: "goty-2022", name: "Game of the Year 2022", category: "award" },
      ])
      .returning();
    await db.insert(gameTags).values([
      { gameId: a.id, tagId: yearly[0]!.id },
      { gameId: b.id, tagId: yearly[1]!.id },
    ]);

    expect((await searchGames(db, "winner old"))[0]).toMatchObject({ goty: true });
    expect((await searchGames(db, "plain"))[0]).toMatchObject({ goty: false });
    expect((await browseGames(db, { tag: "goty" })).games.map((g) => g.title).sort()).toEqual([
      "Winner New",
      "Winner Old",
    ]);
    expect((await listBrowseFilters(db)).tags).toEqual([
      { slug: "goty", name: "Game of the Year", category: "award", count: 2 },
    ]);
    const detail = await getGameBySlug(db, a.slug);
    expect(detail).toMatchObject({ goty: true });
    expect(detail?.tags.map((t) => t.name)).toEqual(["Game of the Year"]);
    expect(plain).toBeDefined();
  });
});
