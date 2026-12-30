import {
  companies,
  gameCompanies,
  gameGenres,
  gameSeries,
  games,
  gameTags,
  genres,
  playtimeSnapshots,
  series,
  tags,
} from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  blockUser,
  compareWith,
  exportAccountData,
  follow,
  gamesFriendsLove,
  getLikeness,
  hideSuggestion,
  listGamesLike,
  listKnownGames,
  listLeftInSeries,
  listSimilarGames,
  listTaste,
  logSave,
  readyToCompare,
  setSlots,
  setStatus,
  showSuggestionAgain,
  suggestGames,
  suggestInRows,
  suggestToCome,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

type Category = (typeof tags.$inferInsert)["category"];
/** What the catalogue calls the labels used here; "genre:" ones are genres. */
const CATEGORY: Record<string, Category> = {
  deckbuilder: "style",
  roguelike: "style",
  soulslike: "style",
  "life-sim": "style",
  "open-world": "style",
  fantasy: "setting",
  "sci-fi": "setting",
  cozy: "setting",
  "2d": "look",
  "3d": "look",
  "single-player": "players",
  violence: "content",
  "esrb-t": "rating",
  goty: "award",
};

/** A game carrying these labels and genres ("genre:puzzle"), well known unless it says otherwise. */
async function game(
  title: string,
  traits: string,
  overrides: Parameters<typeof insertGame>[1] = {},
) {
  const made = await insertGame(db, { title, popularity: 100, ...overrides });
  for (const trait of traits.split(" ").filter(Boolean)) {
    const slug = trait.replace("genre:", "");
    if (trait !== slug) {
      const [genre] = await db
        .insert(genres)
        .values({ slug, name: slug })
        .onConflictDoUpdate({ target: genres.slug, set: { name: slug } })
        .returning();
      await db.insert(gameGenres).values({ gameId: made.id, genreId: genre!.id });
    } else {
      const [tag] = await db
        .insert(tags)
        .values({ slug, name: slug, category: CATEGORY[slug]! })
        .onConflictDoUpdate({ target: tags.slug, set: { name: slug } })
        .returning();
      await db.insert(gameTags).values({ gameId: made.id, tagId: tag!.id });
    }
  }
  return made;
}

async function seriesOf(name: string, ids: string[]) {
  const [made] = await db.insert(series).values({ slug: name.toLowerCase(), name }).returning();
  await db.insert(gameSeries).values(ids.map((gameId) => ({ gameId, seriesId: made!.id })));
}

async function madeBy(gameId: string, studio: string) {
  const [company] = await db
    .insert(companies)
    .values({ slug: studio, name: studio })
    .onConflictDoUpdate({ target: companies.slug, set: { name: studio } })
    .returning();
  await db.insert(gameCompanies).values({ gameId, companyId: company!.id, role: "developer" });
}

const titles = (games: { title: string }[]) => games.map((g) => g.title);

/** The games like one, and how alike they are. */
async function findSimilar(gameId: string) {
  const [made] = await getLikeness(db, [gameId]);
  return (await readyToCompare(db))(made!);
}

describe("similar games", () => {
  it("goes by the labels that say most about a game", async () => {
    const spire = await game("Spire", "deckbuilder roguelike fantasy 2d single-player genre:indie");
    await game("Same kind", "deckbuilder roguelike sci-fi 3d");
    await game("Same look", "fantasy 2d single-player genre:indie");
    await game("Nothing in common", "soulslike 3d");

    const similar = await findSimilar(spire.id);
    const cards = await listSimilarGames(db, spire.id);
    expect(titles(cards)).toEqual(["Same kind", "Same look"]);
    // Whoever shows some of them already asks for the next best.
    const without = [cards[0]!.id];
    expect(titles(await listSimilarGames(db, spire.id, { without, limit: 1 }))).toEqual([
      "Same look",
    ]);
    expect(similar[0]!.match).toBeGreaterThan(2 * similar[1]!.match);
  });

  it("lists the ones like a well-known game with what they share, the most telling first", async () => {
    const spire = await game("Spire", "deckbuilder roguelike fantasy 2d single-player genre:indie");
    const same = await game("Same kind", "deckbuilder roguelike fantasy 3d", {
      summary: "Cards, again.",
    });
    const look = await game("Same look", "2d single-player genre:indie");
    for (const { id } of [spire, look]) await madeBy(id, "mega");
    await game("Nothing in common", "soulslike 3d");
    const known = await listKnownGames(db);
    const compared = { known, findAlike: compareWith(known) };

    const alike = await listGamesLike(db, spire.id, compared);
    expect(alike).toMatchObject([
      {
        id: same.id,
        slug: same.slug,
        summary: "Cards, again.",
        shared: ["deckbuilder", "roguelike", "fantasy"],
        sameDeveloper: false,
      },
      { id: look.id, shared: ["2d", "genre:indie"], sameDeveloper: true },
    ]);
    // Its page doesn't repeat the rest of its series, say.
    const others = await listGamesLike(db, spire.id, { ...compared, without: [same.id] });
    expect(titles(others!)).toEqual(["Same look"]);
    expect(await listGamesLike(db, spire.id, { ...compared, limit: 1 })).toHaveLength(1);
    // One that few people know has no list.
    const unknown = await game("Nobody knows it", "deckbuilder roguelike", { popularity: 0 });
    expect(await listGamesLike(db, unknown.id, compared)).toBeNull();
  });

  it("takes a puzzle for a puzzle, and not for an adventure that has some", async () => {
    const blocks = await game("Falling Blocks", "genre:puzzle");
    const quest = await game("Quest", "fantasy genre:adventure genre:puzzle");
    await game("Matching Gems", "genre:puzzle", { popularity: 40 });
    await game("Another Quest", "genre:adventure genre:puzzle fantasy");
    // Whatever nobody said about the main one counts in full, as before.
    expect(titles(await listSimilarGames(db, blocks.id))[0]).not.toBe("Matching Gems");
    const mainly = async (slug: string, names: string[]) => {
      const [genre] = await db.select().from(genres).where(eq(genres.slug, slug));
      await db.update(games).set({ primaryGenreId: genre!.id }).where(inArray(games.title, names));
    };
    await mainly("puzzle", ["Falling Blocks", "Matching Gems"]);
    await mainly("adventure", ["Quest", "Another Quest"]);
    expect(titles(await listSimilarGames(db, blocks.id))[0]).toBe("Matching Gems");
    expect(titles(await listSimilarGames(db, quest.id))[0]).toBe("Another Quest");
  });

  it("leaves age ratings, content and awards out of it", async () => {
    const base = await game("Base", "violence esrb-t goty single-player 3d");
    await game("Just as violent", "violence esrb-t goty single-player 3d");
    expect(await findSimilar(base.id)).toEqual([]);
  });

  it("doesn't call two games the same because of the little it knows about them", async () => {
    const vague = await game("Vague", "genre:adventure");
    await game("As vague", "genre:adventure");
    const clear = await game("Clear", "soulslike fantasy open-world");
    await game("Much like it", "soulslike fantasy open-world");
    const matchOf = async (id: string) => (await findSimilar(id))[0]!.match;
    expect(await matchOf(vague.id)).toBeLessThan(0.1);
    expect(await matchOf(clear.id)).toBeGreaterThan(0.7);
  });

  it("puts the better known of two first, and one by the same people a little ahead", async () => {
    const base = await game("Base", "soulslike fantasy");
    await game("Obscure", "soulslike fantasy", { popularity: 5 });
    await game("Famous", "soulslike fantasy");
    const sibling = await game("Same studio", "soulslike fantasy");
    await madeBy(base.id, "studio");
    await madeBy(sibling.id, "studio");
    expect(titles(await listSimilarGames(db, base.id))).toEqual([
      "Same studio",
      "Famous",
      "Obscure",
    ]);
  });

  it("shows one edition of each game, none of its own, and only what can be suggested", async () => {
    const original = await game("Original", "soulslike");
    const remaster = await game("Remaster", "soulslike", { parentGameId: original.id });
    await game("Remake", "soulslike", { parentGameId: original.id });
    const other = await game("Other", "soulslike", { popularity: 50 });
    await game("Other, the remaster", "soulslike", { parentGameId: other.id });
    await game("No art", "soulslike", { popularity: 35, coverUrl: null });
    await game("Some DLC", "soulslike", { kind: "dlc" });
    for (const base of [original, remaster])
      expect(titles(await listSimilarGames(db, base.id))).toEqual(["Other, the remaster"]);
  });
});

describe("a player's taste", () => {
  it("goes by ratings first, then by what they did", async () => {
    const user = await insertUser(db);
    const made = await Promise.all(
      ["Loved", "Liked", "Hated", "Pinned", "Finished", "Dropped", "Queued", "Hooked"].map(
        (title) => insertGame(db, { title }),
      ),
    );
    const [loved, liked, hated, pinned, finished, dropped, queued, hooked] = made.map((g) => g.id);
    await logSave(db, user.id, { gameId: loved!, rating: 9 });
    await logSave(db, user.id, { gameId: liked!, rating: 7 });
    // Their last word counts: they liked it once.
    await logSave(db, user.id, { gameId: hated!, rating: 10 });
    await logSave(db, user.id, { gameId: hated!, rating: 2, isReplay: true });
    await setSlots(db, user.id, [pinned!, null, null, null]);
    await setStatus(db, user.id, finished!, "finished");
    await setStatus(db, user.id, dropped!, "dropped");
    await setStatus(db, user.id, queued!, "queued");
    await setStatus(db, user.id, hooked!, "paused");
    await db.insert(playtimeSnapshots).values({
      userId: user.id,
      provider: "steam",
      externalGameId: "1",
      gameId: hooked!,
      minutesTotal: 90 * 60,
    });

    const taste = await listTaste(db, user.id);
    expect(taste.map((g) => [g.title, g.why])).toEqual([
      ["Pinned", "loved"],
      ["Loved", "loved"],
      ["Hooked", "played"],
      ["Finished", "played"],
      ["Liked", "liked"],
      ["Queued", "wanted"],
      ["Dropped", "disliked"],
      ["Hated", "disliked"],
    ]);
    expect(taste[0]!.weight).toBe(1);
    expect(taste.at(-1)!.weight).toBeLessThan(-0.5);
    expect(await listTaste(db, (await insertUser(db)).id)).toEqual([]);
  });
});

describe("games picked for a player", () => {
  it("suggests what's like the games they love, with the reason, and nothing they have", async () => {
    const user = await insertUser(db);
    const spire = await game("Spire", "deckbuilder roguelike");
    const souls = await game("Souls", "soulslike fantasy");
    await game("Card game", "deckbuilder roguelike 2d");
    await game("Hard game", "soulslike fantasy 3d");
    const queued = await game("Queued card game", "deckbuilder roguelike");
    const played = await game("Played card game", "deckbuilder roguelike");
    await game("Played card game, the remaster", "deckbuilder", { parentGameId: played.id });
    await game("Farm", "life-sim cozy");
    await logSave(db, user.id, { gameId: spire.id, rating: 10 });
    await logSave(db, user.id, { gameId: souls.id, rating: 8 });
    await logSave(db, user.id, { gameId: played.id, rating: 5 });
    await setStatus(db, user.id, queued.id, "queued");

    const suggested = await suggestGames(db, user.id);
    expect(suggested.map((s) => [s.game.title, s.because.title, s.because.why])).toEqual([
      ["Card game", "Spire", "loved"],
      ["Hard game", "Souls", "loved"],
    ]);
  });

  it("has nothing to say to someone with nothing logged, or only games they disliked", async () => {
    const user = await insertUser(db);
    const base = await game("Base", "soulslike");
    await game("Alike", "soulslike");
    expect(await suggestGames(db, user.id)).toEqual([]);
    await logSave(db, user.id, { gameId: base.id, rating: 1 });
    expect(await suggestGames(db, user.id)).toEqual([]);
  });

  it("counts games like the ones they disliked against", async () => {
    const user = await insertUser(db);
    const loved = await game("Loved", "roguelike deckbuilder");
    const hated = await game("Hated", "soulslike life-sim");
    await game("Half of each", "roguelike deckbuilder soulslike life-sim");
    // Far enough behind for the day's chance never to swap them.
    await game("Less close", "deckbuilder cozy fantasy");
    await logSave(db, user.id, { gameId: loved.id, rating: 10 });
    expect((await suggestGames(db, user.id)).map((s) => s.game.title)).toEqual([
      "Half of each",
      "Less close",
    ]);
    await logSave(db, user.id, { gameId: hated.id, rating: 1 });
    expect((await suggestGames(db, user.id)).map((s) => s.game.title)).toEqual(["Less close"]);
  });

  it("leaves out what's not for them, until they take it back", async () => {
    const user = await insertUser(db, { handle: "ana" });
    const other = await insertUser(db);
    const base = await game("Base", "soulslike");
    const alike = await game("Alike", "soulslike");
    for (const { id } of [user, other]) await logSave(db, id, { gameId: base.id, rating: 9 });

    await hideSuggestion(db, user.id, alike.id);
    await hideSuggestion(db, user.id, alike.id); // twice is fine
    expect(await suggestGames(db, user.id)).toEqual([]);
    expect(await suggestGames(db, other.id)).toHaveLength(1);
    expect((await exportAccountData(db, user.id)).notForMe).toMatchObject([
      { game: { title: "Alike", slug: alike.slug } },
    ]);

    await showSuggestionAgain(db, user.id, alike.id);
    expect(await suggestGames(db, user.id)).toHaveLength(1);
    await expect(
      hideSuggestion(db, user.id, "00000000-0000-4000-8000-000000000000"),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("mixes reasons in a short list, and gives each its row in a long one", async () => {
    const user = await insertUser(db);
    const spire = await game("Spire", "deckbuilder");
    const farm = await game("Farm", "life-sim");
    for (let n = 1; n <= 8; n++) await game(`Cards ${n}`, "deckbuilder");
    for (let n = 1; n <= 4; n++) await game(`Farm ${n}`, "life-sim 2d");
    await game("Lonely", "soulslike");
    const souls = await game("Souls", "soulslike");
    await logSave(db, user.id, { gameId: spire.id, rating: 10 });
    await logSave(db, user.id, { gameId: farm.id, rating: 8 });
    await logSave(db, user.id, { gameId: souls.id, rating: 8 });

    // Ten games: five at most for each of the three reasons.
    const mixed = await suggestGames(db, user.id, { limit: 10 });
    const reasons = mixed.map((s) => s.because.title);
    expect(["Spire", "Farm", "Souls"].map((r) => reasons.filter((t) => t === r).length)).toEqual([
      5, 4, 1,
    ]);
    // One game doesn't make a row.
    const rows = await suggestInRows(db, user.id, { each: 5 });
    expect(rows.map((r) => [r.because.title, r.games.length])).toEqual([
      ["Spire", 5],
      ["Farm", 4],
    ]);
  });

  it("changes from one day to the next, not from one visit to the next", async () => {
    const user = await insertUser(db);
    const base = await game("Base", "deckbuilder");
    for (let n = 1; n <= 12; n++) await game(`Cards ${n}`, "deckbuilder");
    await logSave(db, user.id, { gameId: base.id, rating: 10 });
    const on = async (day: string) =>
      titles((await suggestGames(db, user.id, { day })).map((s) => s.game));
    const monday = await on("2026-12-21");
    expect(await on("2026-12-21")).toEqual(monday);
    expect(await on("2026-12-22")).not.toEqual(monday);
  });

  it("compares with the games the caller kept", async () => {
    const user = await insertUser(db);
    const base = await game("Base", "deckbuilder");
    await game("Kept", "deckbuilder");
    const kept = JSON.stringify(await listKnownGames(db));
    await game("New", "deckbuilder");
    await logSave(db, user.id, { gameId: base.id, rating: 10 });
    const findAlike = compareWith(JSON.parse(kept));
    const suggested = await suggestGames(db, user.id, { findAlike });
    expect(titles(suggested.map((s) => s.game))).toEqual(["Kept"]);
    expect(titles(await listSimilarGames(db, base.id, { findAlike }))).toEqual(["Kept"]);
  });
});

describe("games the people they follow love", () => {
  it("lists what friends rated 4 blocks or more, once each, most loved first", async () => {
    const [me, ana, ben, blocked, stranger] = await Promise.all(
      ["Me", "Ana", "Ben", "Blocked", "Stranger"].map((name) => insertUser(db, { name })),
    );
    const [both, one, meh, mine] = await Promise.all(
      ["Both love it", "Ana loves it", "Ben is not sure", "I have it"].map((title) =>
        insertGame(db, { title }),
      ),
    );
    for (const friend of [ana, ben, blocked]) await follow(db, me!.id, friend!.id);
    await logSave(db, ana!.id, { gameId: both!.id, rating: 8 });
    await logSave(db, ben!.id, { gameId: both!.id, rating: 9 });
    await logSave(db, ben!.id, { gameId: both!.id, rating: 10, isReplay: true });
    await logSave(db, ana!.id, { gameId: one!.id, rating: 10 });
    await logSave(db, ben!.id, { gameId: meh!.id, rating: 7 });
    await logSave(db, ana!.id, { gameId: mine!.id, rating: 10 });
    await setStatus(db, me!.id, mine!.id, "wishlist");
    await logSave(db, blocked!.id, { gameId: meh!.id, rating: 10 });
    await blockUser(db, me!.id, blocked!.id);
    await logSave(db, stranger!.id, { gameId: meh!.id, rating: 10 });

    const loved = await gamesFriendsLove(db, me!.id);
    expect(loved.map((g) => [g.game.title, g.friends.map((f) => f.name)])).toEqual([
      ["Both love it", ["Ben", "Ana"]],
      ["Ana loves it", ["Ana"]],
    ]);
    await hideSuggestion(db, me!.id, one!.id);
    expect(await gamesFriendsLove(db, me!.id)).toHaveLength(1);
  });
});

describe("suggestions of games to come", () => {
  const today = "2026-12-25";

  it("picks those most like the ones a player loves, however little known", async () => {
    const ana = await insertUser(db, { handle: "ana" });
    const spire = await game("Spire", "deckbuilder roguelike");
    await logSave(db, ana.id, { gameId: spire.id, status: "finished", rating: 10 });
    const coming = { firstReleasedOn: "2027-03-26", popularity: 0 };
    const next = await game("Next one", "deckbuilder roguelike", coming);
    // Far less alike: how alike two are changes a little from day to day, and by their ids.
    await game("Some day", "deckbuilder sci-fi 2d", {
      ...coming,
      firstReleasedOn: "2027-12-31",
    });
    await game("Something else", "soulslike open-world", { ...coming, popularity: 60 });
    await game("Already out", "deckbuilder roguelike", { firstReleasedOn: today });

    const suggested = async () =>
      (await suggestToCome(db, ana.id, today)).map((pick) => [
        pick.game.title,
        "because" in pick ? pick.because.title : pick.series.name,
      ]);
    expect(await suggested()).toEqual([
      ["Next one", "Spire"],
      ["Some day", "Spire"],
    ]);

    // The one they've just wished for stays a while, but not the ones they've had on their list.
    await setStatus(db, ana.id, next.id, "wishlist");
    expect(await suggested()).toHaveLength(2);
    await db.execute(sql`update library_entries set updated_at = now() - interval '2 hours'
      where game_id = ${next.id}`);
    expect(await suggested()).toEqual([["Some day", "Spire"]]);
  });

  it("has none for someone whose taste isn't known", async () => {
    const ana = await insertUser(db, { handle: "ana" });
    await game("Next one", "deckbuilder", { firstReleasedOn: "2027-03-26" });
    expect(await suggestToCome(db, ana.id, today)).toEqual([]);
  });

  it("starts with the next games of the series the player plays, those they like best first", async () => {
    const ana = await insertUser(db, { handle: "ana" });
    /** A series with a game that's out for each rating (or status), and the next one. */
    const seriesWith = async (name: string, ...theirs: (number | "dropped" | "finished")[]) => {
      const [made] = await db.insert(series).values({ slug: name, name }).returning();
      const next = await game(`Next ${name}`, "", { firstReleasedOn: "2027-05-01" });
      const ids = [next.id];
      for (const [i, played] of theirs.entries()) {
        const { id } = await game(`${name} ${i}`, "", { firstReleasedOn: "2020-01-02" });
        ids.push(id);
        if (typeof played === "number") await logSave(db, ana.id, { gameId: id, rating: played });
        else await setStatus(db, ana.id, id, played);
      }
      await db.insert(gameSeries).values(ids.map((gameId) => ({ gameId, seriesId: made!.id })));
      return next;
    };
    await seriesWith("Liked", 7, 6);
    await seriesWith("Loved", 10);
    await seriesWith("Unrated", "finished");
    await seriesWith("Disliked", 3, 4);
    await seriesWith("Given up", "dropped");
    await seriesWith("Not theirs");
    const loved = await suggestToCome(db, ana.id, today);
    expect(loved.map((pick) => [pick.game.title, "series" in pick && pick.series.name])).toEqual([
      ["Next Loved", "Loved"],
      ["Next Liked", "Liked"],
      ["Next Unrated", "Unrated"],
    ]);
    // They fill half of the places at most, and one the player said isn't for them has none.
    expect(await suggestToCome(db, ana.id, today, { limit: 2 })).toHaveLength(1);
    await hideSuggestion(db, ana.id, loved[0]!.game.id);
    expect((await suggestToCome(db, ana.id, today)).map(({ game: { title } }) => title)).toEqual([
      "Next Liked",
      "Next Unrated",
    ]);
  });
});

describe("what's left in the series they play", () => {
  const out = { firstReleasedOn: "2015-03-04" };
  const left = async (userId: string) =>
    (await listLeftInSeries(db, userId)).map(({ game, series }) => [
      game.title,
      series.name,
      `${series.played} of ${series.games}`,
    ]);

  it("is the best-known game they miss of each, the series they like best first", async () => {
    const ana = await insertUser(db, { handle: "ana" });
    const zelda = await Promise.all(
      [90, 80, 70, 60].map((popularity, i) => game(`Zelda ${i + 1}`, "", { ...out, popularity })),
    );
    // Neither what's still to come, nor an expansion, nor what nobody knows and has no cover.
    const others = await Promise.all([
      game("Zelda to come", "", { popularity: 99, firstReleasedOn: "2099-05-06" }),
      game("Zelda DLC", "", { ...out, popularity: 99, kind: "dlc" }),
      game("Zelda unknown", "", { ...out, popularity: 1, coverUrl: null }),
    ]);
    await seriesOf(
      "Zelda",
      [...zelda, ...others].map(({ id }) => id),
    );
    await logSave(db, ana.id, { gameId: zelda[0]!.id, rating: 8 });

    const mario = await Promise.all(["Mario 1", "Mario 2"].map((title) => game(title, "", out)));
    await seriesOf(
      "Mario",
      mario.map(({ id }) => id),
    );
    await logSave(db, ana.id, { gameId: mario[0]!.id, rating: 10 });

    // Five games are out; the one without a cover counts too.
    expect(await left(ana.id)).toEqual([
      ["Mario 2", "Mario", "1 of 2"],
      ["Zelda 2", "Zelda", "1 of 5"],
    ]);

    // One they have, or that isn't for them, gives way to the next. With nothing left, no series.
    await setStatus(db, ana.id, zelda[1]!.id, "wishlist");
    await hideSuggestion(db, ana.id, mario[1]!.id);
    expect(await left(ana.id)).toEqual([["Zelda 3", "Zelda", "1 of 5"]]);
  });

  it("isn't about series they rated low, gave up on or never played", async () => {
    const ana = await insertUser(db, { handle: "ana" });
    for (const [name, played] of [
      ["Low", 3],
      ["Given up", "dropped"],
      ["Not theirs", null],
    ] as const) {
      const [one, two] = [await game(`${name} 1`, "", out), await game(`${name} 2`, "", out)];
      await seriesOf(name, [one.id, two.id]);
      if (typeof played === "number") await logSave(db, ana.id, { gameId: one.id, rating: played });
      else if (played) await setStatus(db, ana.id, one.id, played);
    }
    expect(await left(ana.id)).toEqual([]);
  });

  it("shows a game once, for the smaller of two series that are missing it", async () => {
    const ana = await insertUser(db, { handle: "ana" });
    const [one, two, kart] = [
      await game("Super Mario 1", "", { ...out, popularity: 90 }),
      await game("Super Mario 2", "", { ...out, popularity: 80 }),
      await game("Mario Kart", "", { ...out, popularity: 70 }),
    ];
    await seriesOf("Super Mario", [one.id, two.id]);
    await seriesOf("Mario", [one.id, two.id, kart.id]);
    await setStatus(db, ana.id, one.id, "finished");
    expect(await left(ana.id)).toEqual([["Super Mario 2", "Super Mario", "1 of 2"]]);
  });
});
