import {
  gameLinks,
  gameSales,
  libraryEntries,
  notifications,
  saleAlerts,
} from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type AskSales,
  COUNTRIES,
  checkSales,
  countUnread,
  exportAccountData,
  getSale,
  getSaleAlerts,
  inboxIds,
  listInbox,
  listSales,
  markInboxRead,
  markNotificationRead,
  type Sale,
  setSaleAlerts,
  setStatus,
  stopSaleAlerts,
  summarizeUnread,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

/** An evening of Steam's winter sale, when its prices have been the same since 10:00 in Seattle. */
const now = new Date("2026-12-25T20:17:00Z");
const hoursLater = (n: number) => new Date(now.getTime() + n * 60 * 60 * 1000);
const until = new Date("2027-01-04T18:00:00Z");
const off = (discount: number | null, price = "5,00€"): Sale => ({
  price,
  fullPrice: "20,00€",
  discount,
  until,
});

/** A Steam where these apps are on sale, by country, and what it was asked. */
function steam(sales: Record<string, Record<number, Sale>>) {
  const asked: { country: string; appIds: number[] }[] = [];
  const ask: AskSales = async (appIds, country) => {
    asked.push({ country, appIds: [...appIds].sort((a, b) => a - b) });
    const there = sales[country] ?? {};
    return new Map(appIds.flatMap((id) => (there[id] ? [[id, there[id]] as const] : [])));
  };
  return { ask, asked };
}

let app = 100;
async function game(title: string, { onSteam = true } = {}) {
  const added = await insertGame(db, { title });
  app += 1;
  if (onSteam)
    await db.insert(gameLinks).values({
      gameId: added.id,
      kind: "steam",
      url: `https://store.steampowered.com/app/${app}/`,
    });
  return { ...added, app };
}

async function wish(userId: string, gameId: string, since: Date) {
  await setStatus(db, userId, gameId, "wishlist");
  await db
    .update(libraryEntries)
    .set({ updatedAt: since })
    .where(and(eq(libraryEntries.userId, userId), eq(libraryEntries.gameId, gameId)));
}

/** A player who hears about sales in a country and has wished for these games since yesterday. */
async function wisher(country: string | null, games: { id: string }[]) {
  const user = await insertUser(db);
  for (const { id } of games) await wish(user.id, id, hoursLater(-24));
  if (country) await setSaleAlerts(db, user.id, country);
  return user;
}

const inbox = (userId: string) => listInbox(db, userId, { community: true });
const unread = (userId: string) => countUnread(db, userId, { community: true });
const titles = (sales: { title: string }[]) => sales.map(({ title }) => title);

describe("hearing about sales", () => {
  it("is off until a player says where they buy, and off again when they want", async () => {
    const hades = await game("Hades");
    const user = await wisher(null, [hades]);
    const { ask, asked } = steam({ ES: { [hades.app]: off(75) } });
    expect(await getSaleAlerts(db, user.id)).toBeNull();
    await checkSales(db, ask, { now });
    expect(asked).toEqual([]);

    await expect(setSaleAlerts(db, user.id, "Spain")).rejects.toThrow("Unknown country");
    await setSaleAlerts(db, user.id, "ES");
    expect(await getSaleAlerts(db, user.id)).toEqual({ country: "ES", checkedAt: null });
    await checkSales(db, ask, { now });
    expect(await getSaleAlerts(db, user.id)).toEqual({ country: "ES", checkedAt: now });
    expect(await unread(user.id)).toBe(1);

    await stopSaleAlerts(db, user.id);
    expect(await getSaleAlerts(db, user.id)).toBeNull();
    expect(await inbox(user.id)).toEqual([]);
    expect(await listSales(db, user.id, now)).toEqual([]);
    expect(await getSale(db, user.id, hades.id, now)).toBeNull();
  });

  it("knows every country by its two letters, once", () => {
    const names = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
    expect(COUNTRIES.filter((code) => !names.of(code))).toEqual([]);
    expect(new Set(COUNTRIES.map((code) => names.of(code))).size).toBe(COUNTRIES.length);
    for (const code of ["ES", "US", "GB", "MX", "AR", "JP"]) expect(COUNTRIES).toContain(code);
  });

  it("shows what's on sale with the prices of their country, the most off first", async () => {
    const [hades, celeste, tunic, zelda] = [
      await game("Hades"),
      await game("Celeste"),
      await game("Tunic"),
      await game("Zelda", { onSteam: false }),
    ];
    const spain = await wisher("ES", [hades, celeste, tunic, zelda]);
    const japan = await wisher("JP", [hades]);
    const { ask, asked } = steam({
      ES: { [hades.app]: off(50, "10,00€"), [celeste.app]: off(80, "4,00€") },
      JP: { [hades.app]: { ...off(75), price: "¥ 700", fullPrice: "¥ 2,800" } },
    });
    await checkSales(db, ask, { now });

    // Once for each country, and only about what Steam sells.
    expect(asked).toEqual([
      { country: "ES", appIds: [hades.app, celeste.app, tunic.app] },
      { country: "JP", appIds: [hades.app] },
    ]);
    const sales = await listSales(db, spain.id, now);
    expect(titles(sales)).toEqual(["Celeste", "Hades"]);
    expect(sales[1]?.sale).toEqual(off(50, "10,00€"));
    expect(await getSale(db, spain.id, hades.id, now)).toEqual(off(50, "10,00€"));
    expect(await getSale(db, spain.id, tunic.id, now)).toBeNull();
    expect((await getSale(db, japan.id, hades.id, now))?.price).toBe("¥ 700");
    // Also for a game that isn't on their wishlist: the page says what it costs.
    expect((await getSale(db, japan.id, celeste.id, now))?.price).toBeUndefined();
    const other = await wisher("ES", []);
    expect((await getSale(db, other.id, celeste.id, now))?.price).toBe("4,00€");
  });

  it("asks once a day, after Steam changes its prices, and again when it didn't answer", async () => {
    const hades = await game("Hades");
    const user = await wisher("ES", [hades]);
    const { ask, asked } = steam({});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const down: AskSales = async () => {
      throw new Error("Steam is down");
    };
    expect(await checkSales(db, down, { now })).toEqual({ players: 0, told: 0, left: 1 });
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();

    await checkSales(db, ask, { now: hoursLater(1) });
    expect(asked).toHaveLength(1);
    // The next change is at 18:00 UTC (10:00 in Seattle), and counts an hour later.
    await checkSales(db, ask, { now: new Date("2026-12-26T18:17:00Z") });
    expect(asked).toHaveLength(1);
    await checkSales(db, ask, { now: new Date("2026-12-26T19:17:00Z") });
    expect(asked).toHaveLength(2);
    // In summer their clock is an hour ahead.
    const [july] = [new Date("2027-07-01T18:17:00Z")];
    await checkSales(db, ask, { now: july });
    expect(asked).toHaveLength(3);
    await checkSales(db, ask, { now: new Date("2027-07-02T17:59:00Z") });
    expect(asked).toHaveLength(3);
    // Nothing to ask for someone who wishes for nothing, but they're up to date.
    await setStatus(db, user.id, hades.id, null);
    await checkSales(db, ask, { now: new Date("2027-07-02T18:17:00Z") });
    expect(asked).toHaveLength(3);
    expect((await getSaleAlerts(db, user.id))?.checkedAt).toEqual(new Date("2027-07-02T18:17:00Z"));
  });

  it("asks about a new wish in the next run, without waiting for the next day", async () => {
    const [hades, celeste] = [await game("Hades"), await game("Celeste")];
    const user = await wisher("ES", [hades]);
    const { ask, asked } = steam({ ES: { [celeste.app]: off(80) } });
    await checkSales(db, ask, { now });
    await checkSales(db, ask, { now: hoursLater(1) });
    expect(asked).toHaveLength(1);
    await wish(user.id, celeste.id, hoursLater(1.5));
    expect(await checkSales(db, ask, { now: hoursLater(2) })).toMatchObject({ told: 1 });
    await checkSales(db, ask, { now: hoursLater(3) });
    expect(asked).toHaveLength(2);
  });

  it("stops when the time is up, and goes on with the others the next time", async () => {
    const hades = await game("Hades");
    await wisher("ES", [hades]);
    await wisher("US", [hades]);
    const { ask, asked } = steam({});
    let clock = 1000;
    const time = vi.spyOn(Date, "now").mockImplementation(() => clock);
    const slow: AskSales = (appIds, country) => {
      clock += 5000;
      return ask(appIds, country);
    };
    const result = await checkSales(db, slow, { now, deadline: 2000 });
    time.mockRestore();
    expect(result).toEqual({ players: 1, told: 0, left: 1 });
    await checkSales(db, ask, { now: hoursLater(1) });
    expect(asked.map(({ country }) => country).sort()).toEqual(["ES", "US"]);
  });

  it("looks at once for a player who has just turned it on, and what they see isn't news", async () => {
    const [hades, celeste] = [await game("Hades"), await game("Celeste")];
    const user = await wisher("ES", [hades]);
    const waiting = await wisher("ES", [celeste]);
    const { ask, asked } = steam({ ES: { [hades.app]: off(75), [celeste.app]: off(50) } });
    await checkSales(db, ask, { now, only: user.id });
    expect(asked).toEqual([{ country: "ES", appIds: [hades.app] }]);
    expect(titles(await listSales(db, user.id, now))).toEqual(["Hades"]);
    expect(await unread(user.id)).toBe(0);
    expect(await inbox(user.id)).toMatchObject([{ kind: "sale", read: true, total: 1 }]);
    expect((await getSaleAlerts(db, waiting.id))?.checkedAt).toBeNull();

    // What comes later is.
    await wish(user.id, celeste.id, hoursLater(1));
    await checkSales(db, ask, { now: hoursLater(24) });
    expect(await unread(user.id)).toBe(1);

    // It's up to whoever asked to say that Steam doesn't answer.
    await expect(
      checkSales(db, () => Promise.reject(new Error("down")), { now, only: user.id }),
    ).rejects.toThrow("down");
  });

  it("moves to another country's prices", async () => {
    const hades = await game("Hades");
    const user = await wisher("ES", [hades]);
    const { ask } = steam({ ES: { [hades.app]: off(75) }, US: {} });
    await checkSales(db, ask, { now });
    await setSaleAlerts(db, user.id, "US");
    expect(await listSales(db, user.id, now)).toEqual([]);
    await checkSales(db, ask, { now, only: user.id });
    expect(await getSaleAlerts(db, user.id)).toEqual({ country: "US", checkedAt: now });
    expect(await inbox(user.id)).toEqual([]);
  });

  it("forgets prices that nobody checks any more, and those of a sale that's over", async () => {
    const hades = await game("Hades");
    const user = await wisher("ES", [hades]);
    const { ask } = steam({ ES: { [hades.app]: off(75) } });
    await checkSales(db, ask, { now });
    // It ended, though Steam hasn't been asked again.
    expect(await listSales(db, user.id, new Date("2027-01-04T18:01:00Z"))).toEqual([]);
    // The daily check stopped working: better nothing than what may be wrong.
    expect(await getSale(db, user.id, hades.id, hoursLater(47))).not.toBeNull();
    expect(await getSale(db, user.id, hades.id, hoursLater(49))).toBeNull();
    // Nobody wishes for it now.
    await setStatus(db, user.id, hades.id, "queued");
    await checkSales(db, ask, { now: hoursLater(72) });
    expect(await db.select().from(gameSales)).toEqual([]);
  });
});

describe("notifications of sales", () => {
  it("come once for each sale, all the new ones in one", async () => {
    const [hades, celeste, tunic, inside, braid] = [
      await game("Hades"),
      await game("Celeste"),
      await game("Tunic"),
      await game("Inside"),
      await game("Braid"),
    ];
    const user = await wisher("ES", [hades, celeste, tunic, inside, braid]);
    const sales: Record<number, Sale> = {
      [hades.app]: off(50),
      [celeste.app]: off(80),
      [tunic.app]: off(25),
      [inside.app]: off(90),
    };
    const { ask } = steam({ ES: sales });
    expect(await checkSales(db, ask, { now })).toEqual({ players: 1, told: 1, left: 0 });

    const [news] = await inbox(user.id);
    if (news?.kind !== "sale") throw new Error("No sale");
    expect(titles(news.games)).toEqual(["Inside", "Celeste", "Hades"]);
    expect(news.games[0]?.sale.discount).toBe(90);
    expect(news.total).toBe(4);
    expect(news.owner).toBe(user.handle);
    expect(news.read).toBe(false);
    // One thing to read, though the weekly email says how many games it is.
    expect(await unread(user.id)).toBe(1);
    const since = new Date(news.createdAt.getTime() - 1000);
    expect(await summarizeUnread(db, user.id, { since, community: true })).toMatchObject({
      sales: 4,
      releases: 0,
    });
    const later = new Date(news.createdAt.getTime() + 1000);
    expect((await summarizeUnread(db, user.id, { since: later, community: true })).sales).toBe(0);

    // The day after the same are on sale and one more: that one is new.
    sales[braid.app] = off(60);
    expect(await checkSales(db, ask, { now: hoursLater(24) })).toMatchObject({ told: 1 });
    const both = await inbox(user.id);
    expect(both).toMatchObject([
      { kind: "sale", total: 1, games: [{ title: "Braid" }] },
      { kind: "sale", total: 4 },
    ]);
    expect(await unread(user.id)).toBe(2);
    expect(await checkSales(db, ask, { now: hoursLater(48) })).toMatchObject({ told: 0 });
  });

  it("are read as one, from the inbox or from a phone", async () => {
    const [hades, celeste] = [await game("Hades"), await game("Celeste")];
    const user = await wisher("ES", [hades, celeste]);
    const other = await wisher("ES", [hades]);
    const { ask } = steam({ ES: { [hades.app]: off(50), [celeste.app]: off(80) } });
    await checkSales(db, ask, { now });

    const [news] = await inbox(user.id);
    await markNotificationRead(db, other.id, news?.id ?? "");
    expect(await unread(user.id)).toBe(1);
    await markNotificationRead(db, user.id, news?.id ?? "");
    expect(await unread(user.id)).toBe(0);
    expect(await inbox(user.id)).toMatchObject([{ read: true, total: 2 }]);

    expect(await unread(other.id)).toBe(1);
    await markInboxRead(db, other.id, inboxIds(await inbox(other.id)));
    expect(await unread(other.id)).toBe(0);
  });

  it("go when the sale is over, and come again with the next one", async () => {
    const hades = await game("Hades");
    const user = await wisher("ES", [hades]);
    const on = steam({ ES: { [hades.app]: off(75) } });
    await checkSales(db, on.ask, { now });
    await checkSales(db, steam({}).ask, { now: hoursLater(24) });
    expect(await inbox(user.id)).toEqual([]);
    expect(await db.select().from(notifications)).toEqual([]);
    expect(await checkSales(db, on.ask, { now: hoursLater(48) })).toMatchObject({ told: 1 });
    expect(await unread(user.id)).toBe(1);
  });

  it("leave out what's hardly cheaper, though the wishlist shows it", async () => {
    const [launch, steady] = [await game("New Game"), await game("Never Cheaper")];
    const user = await wisher("ES", [launch, steady]);
    const { ask } = steam({ ES: { [launch.app]: off(10), [steady.app]: off(null) } });
    expect(await checkSales(db, ask, { now })).toMatchObject({ told: 0 });
    expect(await unread(user.id)).toBe(0);
    expect(titles(await listSales(db, user.id, now))).toEqual(["New Game", "Never Cheaper"]);
  });

  it("say nothing of games they no longer wish for", async () => {
    const [hades, celeste] = [await game("Hades"), await game("Celeste")];
    const user = await wisher("ES", [hades, celeste]);
    const { ask } = steam({ ES: { [hades.app]: off(50), [celeste.app]: off(80) } });
    await checkSales(db, ask, { now });
    // Bought.
    await setStatus(db, user.id, celeste.id, "queued");
    expect(await inbox(user.id)).toMatchObject([{ total: 1, games: [{ title: "Hades" }] }]);
    await setStatus(db, user.id, hades.id, "playing");
    expect(await inbox(user.id)).toEqual([]);
    expect(await unread(user.id)).toBe(0);
  });

  it("are for those who asked: others with the same wish hear nothing", async () => {
    const hades = await game("Hades");
    const user = await wisher("ES", [hades]);
    const quiet = await wisher(null, [hades]);
    await checkSales(db, steam({ ES: { [hades.app]: off(50) } }).ask, { now });
    expect(await unread(user.id)).toBe(1);
    expect(await unread(quiet.id)).toBe(0);
    const told = await db.select({ userId: notifications.userId }).from(notifications);
    expect(told).toEqual([{ userId: user.id }]);
  });

  it("go to many players in few questions, and only the latest of endless wishes are looked up", async () => {
    const games = [];
    for (const title of ["Hades", "Celeste", "Tunic"]) games.push(await game(title));
    const players = [];
    for (let i = 0; i < 25; i++) players.push(await wisher("ES", games));
    const { ask, asked } = steam({ ES: { [games[0]!.app]: off(50) } });
    expect(await checkSales(db, ask, { now })).toEqual({ players: 25, told: 25, left: 0 });
    expect(asked).toHaveLength(1);

    // 501 wishes: the oldest isn't looked up.
    const [player, ...others] = players;
    const many = Array.from({ length: 498 }, (_, i) => i);
    for (const i of many) {
      const added = await insertGame(db, { title: `Wish ${i}` });
      await db.insert(gameLinks).values({
        gameId: added.id,
        kind: "steam",
        url: `https://store.steampowered.com/app/${50_000 + i}/`,
      });
      await db
        .insert(libraryEntries)
        .values({ userId: player!.id, gameId: added.id, status: "wishlist" });
    }
    await db
      .update(libraryEntries)
      .set({ updatedAt: new Date("2020-01-01") })
      .where(and(eq(libraryEntries.userId, player!.id), eq(libraryEntries.gameId, games[2]!.id)));
    asked.length = 0;
    await checkSales(db, ask, { now, only: player!.id });
    expect(asked[0]?.appIds).toHaveLength(500);
    expect(asked[0]?.appIds).not.toContain(games[2]!.app);

    // Not too many at once either: another question for the third long list.
    for (const other of others.slice(0, 2))
      await db.execute(sql`insert into ${libraryEntries} (user_id, game_id, status)
        select ${other.id}, game_id, status from ${libraryEntries}
         where user_id = ${player!.id} on conflict do nothing`);
    asked.length = 0;
    const tomorrow = hoursLater(24);
    expect(await checkSales(db, ask, { now: tomorrow })).toMatchObject({ players: 25, left: 0 });
    expect(asked).toHaveLength(2);
  });
});

it("a copy of a player's data says where they buy, and it goes with the account", async () => {
  const user = await wisher("ES", []);
  expect((await exportAccountData(db, user.id)).saleAlerts).toEqual({
    country: "ES",
    since: expect.any(Date),
  });
  const other = await insertUser(db);
  expect((await exportAccountData(db, other.id)).saleAlerts).toBeNull();
  const { users } = await import("@memcard/db/schema");
  await db.delete(users).where(eq(users.id, user.id));
  expect(await db.select().from(saleAlerts)).toEqual([]);
});
