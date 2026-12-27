import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import {
  addSession,
  addToList,
  applyPlaytime,
  type CommunityKind,
  connectAccount,
  createCommunityThread,
  createList,
  dropPlayTimer,
  follow,
  getDailyPuzzle,
  type LibraryStatus,
  logSave,
  rateGame,
  recordSyncResult,
  setStatus,
  startPlayTimer,
  submitDailyGuess,
  utcDay,
} from "@memcard/core";
import { createDb } from "@memcard/db";
import {
  gameGenres,
  gameLinks,
  gamePlatforms,
  gameSeries,
  games,
  genres,
  libraryEntries,
  notifications,
  platforms,
  saleAlerts,
  series,
  users,
} from "@memcard/db/schema";
import { and, eq, inArray } from "drizzle-orm";

// The same .env the app reads (CI sets DATABASE_URL itself).
const rootEnv = new URL("../../../.env", import.meta.url);
if (!process.env.DATABASE_URL && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

/**
 * Makes a freshly signed-up player a moderator. There's no screen for that on
 * purpose (it's done in the database), so the test does the same.
 */
export async function makeModerator(handle: string) {
  await withLocalDb((db) =>
    db.update(users).set({ role: "admin" }).where(eq(users.handle, handle)),
  );
}

/** Starts a discussion of each kind about Hades. */
export async function startDiscussions(handle: string, kinds: CommunityKind[]) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    const [game] = await db.select().from(games).where(eq(games.slug, "hades"));
    if (!user || !game) throw new Error(`No player ${handle} or no Hades`);
    for (const kind of kinds)
      await createCommunityThread(db, user.id, {
        gameId: game.id,
        kind,
        topic: "general",
        title: `Something to say about it (${kind})`,
        body: "Whatever it is, it should be easy to read.",
        hasSpoilers: false,
      });
  });
}

/**
 * Connects a made-up Steam account to a player and reads it twice, an hour apart: they played
 * `minutes` of the game just now. No call to Steam.
 */
export async function playOnSteam(handle: string, slug: string, minutes: number) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    const [game] = await db.select().from(games).where(eq(games.slug, slug));
    if (!user || !game) throw new Error(`No player ${handle} or game ${slug}`);
    await connectAccount(db, user.id, {
      provider: "steam",
      externalId: `e2e-${handle}`,
      displayName: `Steam ${handle}`,
    });
    await recordSyncResult(db, user.id, "steam", { status: "ok" });
    // In the first hour of a UTC day it would have started the day before, maybe in another week.
    const now = new Date(
      Math.max(Date.now(), Math.floor(Date.now() / 86_400_000) * 86_400_000 + 3_600_000),
    );
    for (const [total, at] of [
      [600, new Date(now.getTime() - 3_600_000)],
      [600 + minutes, now],
    ] as const)
      await applyPlaytime(
        db,
        user.id,
        "steam",
        [{ gameId: game.id, externalGameId: "1", minutesTotal: total, lastPlayedAt: null }],
        at,
      );
  });
}

/** Connects a Steam account to a player, by its SteamID. */
export async function connectSteam(handle: string, steamId: string) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    if (!user) throw new Error(`No player ${handle}`);
    await connectAccount(db, user.id, {
      provider: "steam",
      externalId: steamId,
      displayName: `Steam ${handle}`,
    });
  });
}

/** Connects a made-up Steam account that has these games, by slug, with the minutes played. */
export async function ownOnSteam(handle: string, library: Record<string, number>) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    const owned = await db
      .select()
      .from(games)
      .where(inArray(games.slug, Object.keys(library)));
    if (!user || owned.length !== Object.keys(library).length)
      throw new Error(`No player ${handle}, or some of these games: ${Object.keys(library)}`);
    await connectAccount(db, user.id, {
      provider: "steam",
      externalId: `e2e-${handle}`,
      displayName: `Steam ${handle}`,
    });
    await recordSyncResult(db, user.id, "steam", { status: "ok" });
    await applyPlaytime(
      db,
      user.id,
      "steam",
      owned.map((game, i) => ({
        gameId: game.id,
        externalGameId: String(i),
        minutesTotal: library[game.slug] ?? 0,
        lastPlayedAt: new Date("2024-03-01T12:00:00Z"),
      })),
    );
  });
}

/**
 * A player who has rated these games, by slug, from 1 to 10. With a date, it's when they finished
 * them, and a game may go without a rating.
 */
export async function rateGames(
  handle: string,
  ratings: Record<string, number | null>,
  finishedOn?: string,
) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    const rated = await db
      .select()
      .from(games)
      .where(inArray(games.slug, Object.keys(ratings)));
    if (!user || rated.length !== Object.keys(ratings).length)
      throw new Error(`No player ${handle}, or some of these games: ${Object.keys(ratings)}`);
    for (const game of rated) {
      const rating = ratings[game.slug] ?? null;
      if (finishedOn)
        await logSave(db, user.id, { gameId: game.id, finishedOn, rating: rating ?? undefined });
      else await rateGame(db, user.id, game.id, rating, { played: true });
    }
  });
}

/** Tells a player that a year is over, as the hourly job tells everyone on 1 January. */
export async function endYear(handle: string, year: number) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    if (!user) throw new Error(`No player ${handle}`);
    const createdAt = new Date(Date.UTC(year + 1, 0, 1, 10, 17));
    await db.insert(notifications).values({ userId: user.id, kind: "year", createdAt });
  });
}

/** The same for a month ("YYYY-MM"), as on the first day of the next. */
export async function endMonth(handle: string, month: string) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    if (!user) throw new Error(`No player ${handle}`);
    const [year = 0, number = 0] = month.split("-").map(Number);
    const createdAt = new Date(Date.UTC(year, number, 1, 10, 17));
    await db.insert(notifications).values({ userId: user.id, kind: "month", createdAt });
  });
}

/** A play of a game, by its slug, with so many minutes on each of these days. */
export async function playedOnDays(handle: string, slug: string, minutes: Record<string, number>) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    const [game] = await db.select().from(games).where(eq(games.slug, slug));
    if (!user || !game) throw new Error(`No player ${handle} or game ${slug}`);
    const save = await logSave(db, user.id, { gameId: game.id, status: "playing" });
    for (const [playedOn, played] of Object.entries(minutes))
      await addSession(db, user.id, save.id, { playedOn, minutes: played });
  });
}

/** Gives a player the longest name there can be and a bio, with no space to break either at. */
export async function giveLongName(handle: string) {
  await withLocalDb((db) =>
    db
      .update(users)
      .set({ name: "W".repeat(50), bio: `https://example.test/${"a".repeat(180)}` })
      .where(eq(users.handle, handle)),
  );
}

/** Puts these games, by slug, on a new shelf of a player's, and returns the shelf's address. */
export async function makeShelf(handle: string, title: string, slugs: string[]) {
  let path = "";
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    const chosen = await db.select().from(games).where(inArray(games.slug, slugs));
    if (!user || chosen.length !== slugs.length)
      throw new Error(`No player ${handle}, or some of these games: ${slugs}`);
    const shelf = await createList(db, user.id, { title });
    for (const slug of slugs)
      await addToList(db, user.id, shelf.id, chosen.find((game) => game.slug === slug)!.id);
    path = `/u/${handle}/shelves/${shelf.id}`;
  });
  return path;
}

/** Puts games in a player's library: `{ hades: "queued" }`. */
export async function haveGames(handle: string, statuses: Record<string, LibraryStatus>) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    if (!user) throw new Error(`No player ${handle}`);
    const found = await db
      .select()
      .from(games)
      .where(inArray(games.slug, Object.keys(statuses)));
    for (const game of found) await setStatus(db, user.id, game.id, statuses[game.slug] ?? null);
  });
}

/** A player started the clock on a game, by its slug, these minutes ago. */
export async function startedPlaying(handle: string, slug: string, minutesAgo: number) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    const [game] = await db.select().from(games).where(eq(games.slug, slug));
    if (!user || !game) throw new Error(`No player ${handle} or game ${slug}`);
    await dropPlayTimer(db, user.id);
    await startPlayTimer(db, user.id, game.id, new Date(Date.now() - minutesAgo * 60_000));
  });
}

/** Steam was last asked about a player's wishlist two days ago: it's time to ask again. */
export async function salesCheckedLongAgo(handle: string) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    if (!user) throw new Error(`No player ${handle}`);
    await db
      .update(saleAlerts)
      .set({ checkedAt: new Date(Date.now() - 2 * 86_400_000) })
      .where(eq(saleAlerts.userId, user.id));
  });
}

/**
 * Adds a made-up game that's on Steam and comes out on that day (YYYY-MM-DD), in one of the series
 * there are if it's told which (the end of its address). `gone` removes it.
 */
export async function announceGame(title: string, firstReleasedOn: string, inSeries?: string) {
  const id = randomUUID();
  const slug = `e2e-${id}`;
  await withLocalDb(async (db) => {
    const [genre] = await db.select().from(genres).where(eq(genres.slug, "puzzle"));
    const [platform] = await db.select().from(platforms).where(eq(platforms.slug, "win"));
    if (!genre || !platform) throw new Error("The catalogue has no puzzles, or none for Windows");
    await db.insert(games).values({
      id,
      slug,
      title,
      firstReleasedOn,
      coverUrl: "/covers/portal-2.webp",
      primaryGenreId: genre.id,
    });
    await db.insert(gameGenres).values({ gameId: id, genreId: genre.id });
    await db.insert(gamePlatforms).values({ gameId: id, platformId: platform.id });
    const app = 1_000_000_000 + Math.floor(Math.random() * 1_000_000_000);
    const url = `https://store.steampowered.com/app/${app}/`;
    await db.insert(gameLinks).values({ gameId: id, kind: "steam", url });
    if (inSeries) {
      const [its] = await db.select().from(series).where(eq(series.slug, inSeries));
      if (!its) throw new Error(`The catalogue has no series ${inSeries}`);
      await db.insert(gameSeries).values({ gameId: id, seriesId: its.id });
    }
  });
  return {
    slug,
    /** Its day comes: today, for those who have waited for it since yesterday. */
    comesOut: () =>
      withLocalDb(async (db) => {
        const today = new Date().toISOString().slice(0, 10);
        await db.update(games).set({ firstReleasedOn: today }).where(eq(games.id, id));
        await db
          .update(libraryEntries)
          .set({ updatedAt: new Date(Date.now() - 86_400_000) })
          .where(eq(libraryEntries.gameId, id));
      }),
    gone: () => withLocalDb((db) => db.delete(games).where(eq(games.id, id))),
  };
}

/**
 * Adds a famous racing game of 1992 without a cover, on a console nothing else is on, which Browse
 * filters by with its slug. `gone` removes both.
 */
export async function oldConsoleGame(title: string) {
  const [id, platformId] = [randomUUID(), randomUUID()];
  const [slug, platform] = [`e2e-${id}`, `e2e-${platformId}`];
  await withLocalDb(async (db) => {
    const [genre] = await db.select().from(genres).where(eq(genres.slug, "racing"));
    if (!genre) throw new Error("The catalogue has no racing games");
    await db.insert(platforms).values({ id: platformId, slug: platform, name: "E2E console" });
    await db.insert(games).values({
      id,
      slug,
      title,
      firstReleasedOn: "1992-08-27",
      primaryGenreId: genre.id,
      popularity: 40,
    });
    await db.insert(gameGenres).values({ gameId: id, genreId: genre.id });
    await db.insert(gamePlatforms).values({ gameId: id, platformId });
  });
  return {
    slug,
    platform,
    gone: () =>
      withLocalDb(async (db) => {
        await db.delete(games).where(eq(games.id, id));
        await db.delete(platforms).where(eq(platforms.id, platformId));
      }),
  };
}

/** Makes a player follow some new people: more than fit side by side on a phone's screen. */
export async function followPeople(handle: string, count = 6) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    if (!user) throw new Error(`No player ${handle}`);
    const people = Array.from({ length: count }, (_, i) => {
      const name = `friend${i}_${Date.now().toString(36)}`;
      return { id: randomUUID(), name, handle: name, email: `${name}@example.test` };
    });
    await db.insert(users).values(people);
    for (const person of people) await follow(db, user.id, person.id);
  });
}

/** One player starts to follow another, without going to their profile. */
export async function startFollowing(handle: string, whom: string) {
  await withLocalDb(async (db) => {
    const idOf = async (one: string) => {
      const [user] = await db.select().from(users).where(eq(users.handle, one));
      if (!user) throw new Error(`No player ${one}`);
      return user.id;
    };
    await follow(db, await idOf(handle), await idOf(whom), { notify: false });
  });
}

/** What solves today's puzzle. */
export async function dailyAnswer(day = utcDay()) {
  let answer = "";
  await withLocalDb(async (db) => {
    ({ answer } = await getDailyPuzzle(db, day));
  });
  return answer;
}

/** A player solved the daily puzzle at the first try, on its day, that many days ago each time. */
export async function playedDaily(handle: string, daysAgo: number[]) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    if (!user) throw new Error(`No player ${handle}`);
    for (const days of daysAgo) {
      const then = new Date(Date.now() - days * 86_400_000);
      const { day, answer } = await getDailyPuzzle(db, utcDay(then));
      await submitDailyGuess(db, user.id, day, answer, then);
    }
  });
}

async function withLocalDb(run: (db: ReturnType<typeof createDb>) => Promise<unknown>) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // Never touch a remote database (the .env may point at one for bulk imports).
  const host = new URL(url).hostname;
  if (host !== "localhost" && host !== "127.0.0.1")
    throw new Error(`Refusing to change ${host}: e2e needs a local database`);
  const db = createDb(url, { max: 1 });
  try {
    await run(db);
  } finally {
    await db.close();
  }
}

/** A game has been "Playing" for these many days, without a word about it. */
export async function stoodStill(handle: string, slug: string, days: number) {
  await withLocalDb(async (db) => {
    const [user] = await db.select().from(users).where(eq(users.handle, handle));
    const [game] = await db.select().from(games).where(eq(games.slug, slug));
    if (!user || !game) throw new Error(`No player ${handle} or game ${slug}`);
    await setStatus(db, user.id, game.id, "playing");
    await db
      .update(libraryEntries)
      .set({ updatedAt: new Date(Date.now() - days * 86_400_000) })
      .where(and(eq(libraryEntries.userId, user.id), eq(libraryEntries.gameId, game.id)));
  });
}
