import {
  follows,
  libraryEntries,
  notifications,
  playSessions,
  recommendations,
  saves,
} from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  blockUser,
  exportAccountData,
  follow,
  hideSuggestion,
  listInbox,
  listListeners,
  listRecommended,
  listRecommenders,
  logSave,
  MAX_LISTENERS,
  MOST_A_DAY,
  recommendGame,
  requireEmailVerification,
  setStatus,
  summarizeUnread,
  tellRecommenders,
  unfollow,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR);

/** Ana, and people who follow Ana. */
async function anaAnd<const Names extends string[]>(...names: Names) {
  const ana = await insertUser(db, { name: "Ana", handle: "ana" });
  const people: Record<string, Awaited<ReturnType<typeof insertUser>>> = {};
  for (const name of names) {
    const person = await insertUser(db, { name, handle: name.toLowerCase() });
    await follow(db, person.id, ana.id, { notify: false });
    people[name] = person;
  }
  return { ana, ...people } as { ana: typeof ana } & Record<Names[number], typeof ana>;
}

const inbox = (userId: string) => listInbox(db, userId, { community: true });

describe("recommending a game", () => {
  it("reaches the followers it's meant for, once, with why", async () => {
    const { ana, Luis, Bea } = await anaAnd("Luis", "Bea");
    const stranger = await insertUser(db, { name: "Stranger" });
    const hades = await insertGame(db, { title: "Hades", slug: "hades" });

    const to = [Luis.id, stranger.id];
    const sent = await recommendGame(db, ana.id, { gameId: hades.id, to, reason: "love" });
    // Only people who follow a player hear from them.
    expect(sent).toEqual([Luis.id]);
    expect(await inbox(stranger.id)).toEqual([]);
    expect(await inbox(Bea.id)).toEqual([]);
    expect(await inbox(Luis.id)).toMatchObject([
      {
        kind: "recommendation",
        reason: "love",
        read: false,
        actor: { handle: "ana" },
        game: { title: "Hades", slug: "hades" },
      },
    ]);
    // Once, whatever the reason is the next time.
    expect(await recommendGame(db, ana.id, { gameId: hades.id, to, reason: "story" })).toEqual([]);
    expect(await inbox(Luis.id)).toHaveLength(1);
    // Two games from the same person are two notifications.
    const celeste = await insertGame(db, { title: "Celeste" });
    await recommendGame(db, ana.id, { gameId: celeste.id, to: [Luis.id], reason: "short" });
    expect(await inbox(Luis.id)).toHaveLength(2);
    expect(await summarizeUnread(db, Luis.id, { since: ago(1), community: true })).toMatchObject({
      recommendations: 2,
      recommendationsPlayed: 0,
      follows: 0,
    });

    // The game's page says who, the latest first.
    await follow(db, Luis.id, Bea.id);
    await db
      .insert(recommendations)
      .values({ fromId: Bea.id, toId: Luis.id, gameId: hades.id, reason: "talk" });
    expect(await listRecommenders(db, Luis.id, hades.id)).toMatchObject([
      { name: "Bea", reason: "talk" },
      { name: "Ana", reason: "love" },
    ]);
    expect(await listRecommenders(db, Bea.id, hades.id)).toEqual([]);
  });

  it("asks for people, a reason and a game that exists, from someone with a verified address", async () => {
    const { ana, Luis } = await anaAnd("Luis");
    const hades = await insertGame(db);
    const give = (input: object) =>
      recommendGame(db, ana.id, {
        gameId: hades.id,
        to: [Luis.id],
        reason: "love",
        ...input,
      } as Parameters<typeof recommendGame>[2]);
    await expect(give({ to: [] })).rejects.toThrow("Choose who");
    const crowd = Array.from({ length: MAX_LISTENERS + 1 }, (_, i) => `user${i}`);
    await expect(give({ to: crowd })).rejects.toThrow("people at once");
    await expect(give({ reason: "buy it!" })).rejects.toThrow();
    await expect(give({ gameId: "hades" })).rejects.toThrow();
    await expect(give({ gameId: crypto.randomUUID() })).rejects.toThrow("Game");
    await requireEmailVerification(db, Luis.id);
    await expect(
      recommendGame(db, Luis.id, { gameId: hades.id, to: [ana.id], reason: "love" }),
    ).rejects.toThrow("Verify your email");
    expect(await db.select().from(recommendations)).toEqual([]);
  });

  it("lists who to tell, first the ones who don't know the game", async () => {
    const { ana, Luis, Bea, Carl, Dani } = await anaAnd("Luis", "Bea", "Carl", "Dani");
    const hades = await insertGame(db);
    await setStatus(db, Bea.id, hades.id, "queued");
    await logSave(db, Carl.id, { gameId: hades.id, rating: 8 });
    await recommendGame(db, ana.id, { gameId: hades.id, to: [Dani.id], reason: "love" });
    const listeners = await listListeners(db, ana.id, hades.id);
    expect(listeners.map(({ name, status, played, told }) => [name, status, played, told])).toEqual(
      [
        ["Bea", "queued", false, false],
        ["Luis", null, false, false],
        ["Carl", "finished", true, false],
        ["Dani", null, false, true],
      ],
    );
    expect(await listListeners(db, Luis.id, hades.id)).toEqual([]);
    expect(await listListeners(db, ana.id, "not-an-id")).toEqual([]);
  });

  it("doesn't let one person flood another", async () => {
    const { ana, Luis, Bea } = await anaAnd("Luis", "Bea");
    const give = async (to: string[], now = new Date()) => {
      const game = await insertGame(db);
      return recommendGame(db, ana.id, { gameId: game.id, to, reason: "love" }, { now });
    };
    for (let i = 0; i < MOST_A_DAY; i++) expect(await give([Luis.id])).toEqual([Luis.id]);
    expect(await give([Luis.id, Bea.id])).toEqual([Bea.id]);
    const game = await insertGame(db);
    const full = async (now?: Date) =>
      (await listListeners(db, ana.id, game.id, { now })).map(({ name, full }) => [name, full]);
    expect(await full()).toEqual([
      ["Bea", false],
      ["Luis", true],
    ]);
    // Tomorrow is another day.
    const tomorrow = new Date(Date.now() + 25 * HOUR);
    expect(await full(tomorrow)).toContainEqual(["Luis", false]);
    expect(await give([Luis.id], tomorrow)).toEqual([Luis.id]);
  });

  it("stops with an unfollow, and a block takes them all away", async () => {
    const { ana, Luis } = await anaAnd("Luis");
    const [hades, celeste] = [await insertGame(db), await insertGame(db)];
    await recommendGame(db, ana.id, { gameId: hades.id, to: [Luis.id], reason: "love" });
    await unfollow(db, Luis.id, ana.id);
    expect(
      await recommendGame(db, ana.id, { gameId: celeste.id, to: [Luis.id], reason: "love" }),
    ).toEqual([]);
    expect(await listRecommenders(db, Luis.id, hades.id)).toHaveLength(1);
    await blockUser(db, Luis.id, ana.id);
    expect(await listRecommenders(db, Luis.id, hades.id)).toEqual([]);
    expect(await inbox(Luis.id)).toEqual([]);
    expect(await db.select().from(follows)).toEqual([]);
  });
});

describe("what was recommended to a player", () => {
  it("waits among their suggestions until they do something with it", async () => {
    const { ana, Luis } = await anaAnd("Luis");
    const bea = await insertUser(db, { name: "Bea" });
    await follow(db, Luis.id, bea.id);
    const titles = ["Hades", "Celeste", "Tunic", "Inside"];
    const [hades, celeste, tunic, inside] = await Promise.all(
      titles.map((title) => insertGame(db, { title })),
    );
    if (!hades || !celeste || !tunic || !inside) throw new Error("No games");
    let minutes = 60;
    const give = (from: string, gameId: string, reason: "love" | "together") =>
      recommendGame(db, from, { gameId, to: [Luis.id], reason }, { now: ago(minutes-- / 60) });
    await give(ana.id, hades.id, "love");
    await give(ana.id, celeste.id, "love");
    await give(ana.id, tunic.id, "love");
    await give(ana.id, inside.id, "love");
    await give(bea.id, hades.id, "together");

    await setStatus(db, Luis.id, celeste.id, "queued");
    await hideSuggestion(db, Luis.id, tunic.id);
    const waiting = await listRecommended(db, Luis.id);
    expect(
      waiting.map(({ game, by }) => [game.title, by.map(({ name, reason }) => [name, reason])]),
    ).toEqual([
      [
        "Hades",
        [
          ["Bea", "together"],
          ["Ana", "love"],
        ],
      ],
      ["Inside", [["Ana", "love"]]],
    ]);
    expect(await listRecommended(db, Luis.id, { limit: 1 })).toHaveLength(1);
    expect(await listRecommended(db, ana.id)).toEqual([]);
  });

  it("is in the copy of their data, and in the other player's", async () => {
    const { ana, Luis } = await anaAnd("Luis");
    const hades = await insertGame(db, { title: "Hades" });
    await recommendGame(db, ana.id, { gameId: hades.id, to: [Luis.id], reason: "story" });
    const hers = (await exportAccountData(db, ana.id)).recommendations;
    expect(hers).toMatchObject({
      given: [{ game: { title: "Hades" }, handle: "luis", reason: "story", playedAt: null }],
      received: [],
    });
    const his = (await exportAccountData(db, Luis.id)).recommendations;
    expect(his).toMatchObject({ given: [], received: [{ handle: "ana", reason: "story" }] });
    const preview = await exportAccountData(db, Luis.id, new Date(), { social: false });
    expect(preview.recommendations).toEqual({ given: [], received: [] });
  });
});

describe("hearing that a recommendation was followed", () => {
  /** Ana recommended a game to Luis two hours ago; then Luis does something, and the hourly job runs. */
  async function whenLuis(does: (luis: string, gameId: string) => Promise<unknown>) {
    const { ana, Luis } = await anaAnd("Luis");
    const game = await insertGame(db, { title: "Hades" });
    await recommendGame(
      db,
      ana.id,
      { gameId: game.id, to: [Luis.id], reason: "love" },
      { now: ago(2) },
    );
    await does(Luis.id, game.id);
    const told = await tellRecommenders(db);
    // The next hours there's nothing more to tell.
    expect(await tellRecommenders(db)).toBe(0);
    return { told, news: await inbox(ana.id), ana, Luis, game };
  }

  it("tells whoever recommended it, once", async () => {
    const { told, news, Luis, game, ana } = await whenLuis((luis, gameId) =>
      setStatus(db, luis, gameId, "playing"),
    );
    expect(told).toBe(1);
    expect(news).toMatchObject([
      { kind: "recommendation_played", actor: { handle: "luis" }, game: { title: "Hades" } },
    ]);
    await setStatus(db, Luis.id, game.id, "finished");
    expect(await tellRecommenders(db)).toBe(0);
    expect(await summarizeUnread(db, ana.id, { since: ago(1), community: true })).toMatchObject({
      recommendations: 0,
      recommendationsPlayed: 1,
    });
  });

  it("counts a play they logged, and a day a connected account recorded", async () => {
    expect((await whenLuis((luis, gameId) => logSave(db, luis, { gameId, rating: 9 }))).told).toBe(
      1,
    );
    await resetDb(db);
    const { told } = await whenLuis(async (userId, gameId) => {
      const [save] = await db
        .insert(saves)
        .values({ userId, gameId, importedAt: new Date() })
        .returning();
      if (!save) throw new Error("No save");
      const playedOn = new Date().toISOString().slice(0, 10);
      await db
        .insert(playSessions)
        .values({ saveId: save.id, playedOn, minutes: 30, source: "steam" });
    });
    expect(told).toBe(1);
  });

  it("says nothing for what an import brought, a queued game, or one they'd played before", async () => {
    const imported = await whenLuis(async (userId, gameId) => {
      await db.insert(saves).values({ userId, gameId, importedAt: new Date() });
      await db.insert(libraryEntries).values({ userId, gameId, status: "finished" });
    });
    expect(imported.told).toBe(0);
    await resetDb(db);
    expect((await whenLuis((luis, gameId) => setStatus(db, luis, gameId, "queued"))).told).toBe(0);
    await resetDb(db);
    const before = await whenLuis(async (userId, gameId) => {
      await db.insert(saves).values({ userId, gameId, createdAt: ago(48) });
      await setStatus(db, userId, gameId, "playing");
    });
    expect(before).toMatchObject({ told: 0, news: [] });
  });

  it("takes everything along when the one it went to leaves", async () => {
    const { Luis } = await whenLuis((luis, gameId) => setStatus(db, luis, gameId, "playing"));
    const { users } = await import("@memcard/db/schema");
    await db.delete(users).where(eq(users.id, Luis.id));
    expect(await db.select().from(recommendations)).toEqual([]);
    expect(await db.select().from(notifications)).toEqual([]);
  });
});
