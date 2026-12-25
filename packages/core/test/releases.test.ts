import {
  gameExternalIds,
  gameLinks,
  gamePlatforms,
  games,
  libraryEntries,
  notifications,
  platforms,
} from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type AskSteam,
  betterDate,
  exportAccountData,
  listInbox,
  refreshReleases,
  type StoreRelease,
  setStatus,
  summarizeUnread,
  surelyOut,
  tellReleases,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const out = (at: string, on = at.slice(0, 10)): StoreRelease => ({
  out: true,
  on,
  at: new Date(at),
});
const toCome = (on: string | null): StoreRelease => ({ out: false, on, at: null });

/** A Steam that says this of the games with these app ids, and what it was asked. */
function steam(says: Record<number, StoreRelease> = {}) {
  const asked: number[] = [];
  const ask: AskSteam = async (appIds) => {
    asked.push(...appIds);
    return new Map(appIds.flatMap((id) => (says[id] ? [[id, says[id]] as const] : [])));
  };
  return { ask, asked };
}

let app = 0;
async function game(
  title: string,
  firstReleasedOn: string | null,
  { onSteam = true, consoles = false }: { onSteam?: boolean; consoles?: boolean } = {},
) {
  const added = await insertGame(db, { title, firstReleasedOn });
  app += 1;
  if (onSteam)
    await db.insert(gameLinks).values({
      gameId: added.id,
      kind: "steam",
      url: `https://store.steampowered.com/app/${app}/`,
    });
  for (const slug of consoles ? ["win", "ps5"] : ["win"]) {
    const [platform] = await db
      .insert(platforms)
      .values({ slug, name: slug })
      .onConflictDoUpdate({ target: platforms.slug, set: { name: slug } })
      .returning();
    await db.insert(gamePlatforms).values({ gameId: added.id, platformId: platform!.id });
  }
  return { ...added, app };
}

/** On someone's list since that day. */
async function wants(
  userId: string,
  gameId: string,
  since = "2026-11-01",
  status: "wishlist" | "queued" | "playing" = "wishlist",
) {
  await setStatus(db, userId, gameId, status);
  await db
    .update(libraryEntries)
    .set({ updatedAt: new Date(`${since.length > 10 ? since : `${since}T10:00:00Z`}`) })
    .where(eq(libraryEntries.gameId, gameId));
}

const dateOf = async (id: string) =>
  (await db.select({ on: games.firstReleasedOn }).from(games).where(eq(games.id, id)))[0]?.on;
const told = async (userId: string) =>
  (await listInbox(db, userId, { community: false })).map(
    (item) => item.kind === "release" && item.game.title,
  );

describe("the date to keep once Steam says when a game comes out", () => {
  const today = "2026-12-25";
  const better = (kept: string | null, says: StoreRelease, consoles = false) =>
    betterDate({ kept, consoles }, says, today);

  it("takes a day over a year, a new day, and a new year", () => {
    expect(better("2027-01-01", toCome("2027-03-26"))).toBe("2027-03-26");
    expect(better("2026-01-01", out("2026-09-04T17:00:00Z"))).toBe("2026-09-04");
    expect(better("2027-02-10", toCome("2027-05-18"))).toBe("2027-05-18");
    expect(better("2027-02-10", toCome("2028-12-31"))).toBe("2028-12-31");
    expect(better(null, toCome("2027-03-26"))).toBe("2027-03-26");
    expect(better(null, out("2026-12-20T17:00:00Z"))).toBe("2026-12-20");
  });

  it("keeps what's surer already", () => {
    // Steam only shows the year.
    expect(better("2027-02-10", toCome("2027-12-31"))).toBeUndefined();
    // The same day in another part of the world.
    expect(better("2027-02-10", toCome("2027-02-09"))).toBeUndefined();
    expect(better("2026-12-20", out("2026-12-19T23:00:00Z"))).toBeUndefined();
    // It was out on a console before.
    expect(better("2026-12-12", out("2026-12-20T17:00:00Z"), true)).toBeUndefined();
    expect(better("2026-12-20", toCome("2027-06-01"), true)).toBeUndefined();
    // An old game that came to Steam later, whose first release nobody told us.
    expect(better(null, out("2015-05-05T17:00:00Z"))).toBeUndefined();
    expect(better(null, toCome(null))).toBeUndefined();
    expect(better("2027-02-10", toCome(null))).toBeUndefined();
  });

  it("knows a game that didn't come out when it was said", () => {
    expect(better("2026-12-20", toCome("2027-02-02"))).toBe("2027-02-02");
    expect(better("2026-12-20", toCome(null))).toBeNull();
    // Steam's own date has passed too.
    expect(better("2026-12-20", toCome("2026-12-21"))).toBeNull();
    // Later today.
    expect(better("2026-12-25", toCome("2026-12-25"))).toBeUndefined();
  });

  it("keeps games with only a year among those to come", () => {
    expect(better("2027-01-01", toCome("2027-12-31"))).toBe("2027-12-31");
    expect(better("2027-01-01", toCome(null))).toBe("2027-12-31");
    expect(better("2027-12-31", toCome(null))).toBeUndefined();
    expect(better("2026-01-01", toCome("2027-12-31"))).toBe("2027-12-31");
    expect(better("2025-01-01", toCome(null))).toBeUndefined();
  });
});

describe("whether a game is out for certain", () => {
  it("needs the day, or a whole year to have passed", () => {
    expect(surelyOut("2026-12-25", "2026-12-25")).toBe(true);
    expect(surelyOut("2026-12-26", "2026-12-25")).toBe(false);
    expect(surelyOut(null, "2026-12-25")).toBe(false);
    expect(surelyOut("2027-01-01", "2027-01-01")).toBe(false);
    expect(surelyOut("2027-01-01", "2027-12-31")).toBe(false);
    expect(surelyOut("2027-01-01", "2028-01-01")).toBe(true);
    expect(surelyOut("1998-01-01", "2026-12-25")).toBe(true);
    expect(surelyOut("2026-12-31", "2027-02-01")).toBe(false);
  });
});

describe("asking Steam about the games to come", () => {
  const now = new Date("2026-12-25T05:30:00Z");

  it("asks about those whose date may change, and saves what changed", async () => {
    const ana = await insertUser(db);
    const exact = await game("Exact", "2027-01-01");
    const delayed = await game("Delayed", "2027-01-20");
    const same = await game("Same", "2027-02-02");
    const thisYear = await game("This year", "2026-01-01");
    const justOut = await game("Just out", "2026-12-20");
    const undated = await game("Undated, wanted", null);
    const overdue = await game("Overdue, wanted", "2026-08-08");
    for (const { id } of [undated, overdue]) await wants(ana.id, id);
    const unknown = await game("Not on sale any more", "2027-05-05");
    // Not these: out long ago, nobody waits for it, not on Steam, or known from someone better.
    const old = await game("Old, wanted", "2020-02-02");
    await wants(ana.id, old.id);
    await game("Undated", null);
    await game("Out since August", "2026-08-08");
    await game("On a console", "2027-03-03", { onSteam: false });
    const curated = await game("Curated", "2027-01-01");
    await db
      .insert(gameExternalIds)
      .values({ gameId: curated.id, provider: "seed", externalId: "curated" });

    const { ask, asked } = steam({
      [exact.app]: toCome("2027-03-26"),
      [delayed.app]: toCome("2027-06-01"),
      [same.app]: toCome("2027-02-02"),
      [thisYear.app]: out("2026-09-04T17:00:00Z"),
      [justOut.app]: out("2026-12-20T17:00:00Z"),
      [undated.app]: toCome("2027-12-31"),
      [overdue.app]: toCome("2027-07-07"),
      [curated.app]: toCome("2027-04-04"),
    });
    expect(await refreshReleases(db, ask, { now })).toEqual({ asked: 8, known: 7, changed: 5 });
    const all = [exact, delayed, same, thisYear, justOut, undated, overdue, unknown];
    expect(new Set(asked)).toEqual(new Set(all.map((g) => g.app)));
    expect(await Promise.all([...all, curated].map((g) => dateOf(g.id)))).toEqual([
      "2027-03-26",
      "2027-06-01",
      "2027-02-02",
      "2026-09-04",
      "2026-12-20",
      "2027-12-31",
      "2027-07-07",
      "2027-05-05",
      "2027-01-01",
    ]);

    // Nothing new the next time.
    expect(await refreshReleases(db, ask, { now })).toMatchObject({ changed: 0 });
  });

  it("asks a hundred at a time, up to a limit, the best known first", async () => {
    const some = await db
      .insert(games)
      .values(
        Array.from({ length: 130 }, (_, i) => ({
          slug: `soon-${i}`,
          title: `Soon ${i}`,
          firstReleasedOn: "2027-04-04",
          popularity: i % 100,
        })),
      )
      .returning();
    await db.insert(gameLinks).values(
      some.map(({ id }, i) => ({
        gameId: id,
        kind: "steam" as const,
        url: `https://store.steampowered.com/app/${1000 + i}/`,
      })),
    );
    const batches: number[][] = [];
    const ask: AskSteam = async (ids) => {
      batches.push(ids);
      return new Map();
    };
    await refreshReleases(db, ask, { now, limit: 120 });
    expect(batches.map((batch) => batch.length)).toEqual([100, 20]);
    expect(batches[0]?.[0]).toBe(1099);
  });
});

describe("telling who was waiting that a game is out", () => {
  const now = new Date("2026-12-25T18:17:00Z");

  it("tells everyone with it on their list, once", async () => {
    const [ana, luis, bea] = [await insertUser(db), await insertUser(db), await insertUser(db)];
    const silksong = await game("Silksong", "2026-12-25");
    await wants(ana.id, silksong.id);
    await wants(luis.id, silksong.id, "2026-12-01", "queued");
    await wants(bea.id, silksong.id, "2026-12-01", "playing");

    // Its day has come, and it's not there yet.
    const early = steam({ [silksong.app]: toCome("2026-12-25") });
    expect(await tellReleases(db, early.ask, new Date("2026-12-25T09:17:00Z"))).toBe(0);

    const { ask, asked } = steam({ [silksong.app]: out("2026-12-25T18:00:00Z") });
    expect(await tellReleases(db, ask, now)).toBe(2);
    expect(await told(ana.id)).toEqual(["Silksong"]);
    expect(await told(luis.id)).toEqual(["Silksong"]);
    expect(await told(bea.id)).toEqual([]);
    expect(asked).toEqual([silksong.app]);

    // Nobody's left to tell, so nobody asks.
    expect(await tellReleases(db, ask, now)).toBe(0);
    expect(asked).toEqual([silksong.app]);
  });

  it("counts from when each one added it", async () => {
    const [ana, luis, bea] = [await insertUser(db), await insertUser(db), await insertUser(db)];
    const game1 = await game("Out at six", "2026-12-25");
    const add = async (userId: string, since: string) => {
      await setStatus(db, userId, game1.id, "wishlist");
      await db
        .update(libraryEntries)
        .set({ updatedAt: new Date(since) })
        .where(eq(libraryEntries.userId, userId));
    };
    await add(ana.id, "2026-12-25T11:00:00Z");
    await add(luis.id, "2026-12-25T18:05:00Z");
    const { ask } = steam({ [game1.app]: out("2026-12-25T18:00:00Z") });
    expect(await tellReleases(db, ask, now)).toBe(1);
    expect(await told(ana.id)).toEqual(["Out at six"]);
    expect(await told(luis.id)).toEqual([]);
    expect(await told(bea.id)).toEqual([]);
  });

  it("goes by the date alone for a game that isn't on Steam, from noon", async () => {
    const ana = await insertUser(db);
    const zelda = await game("On a console", "2026-12-25", { onSteam: false, consoles: true });
    const onlyYear = await game("Some day in 2027", "2027-01-01", { onSteam: false });
    await wants(ana.id, zelda.id);
    await wants(ana.id, onlyYear.id);
    const { ask, asked } = steam();
    expect(await tellReleases(db, ask, new Date("2026-12-25T11:17:00Z"))).toBe(0);
    expect(await tellReleases(db, ask, new Date("2026-12-25T12:17:00Z"))).toBe(1);
    expect(await told(ana.id)).toEqual(["On a console"]);
    // On New Year's Day nothing says that it's out.
    expect(await tellReleases(db, ask, new Date("2027-01-01T12:17:00Z"))).toBe(0);
    expect(asked).toEqual([]);
  });

  it("waits a day more when Steam doesn't answer", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const ana = await insertUser(db);
    const silent = await game("Silent", "2026-12-25");
    await wants(ana.id, silent.id);
    const down: AskSteam = async () => {
      throw new Error("Steam request failed (503)");
    };
    expect(await tellReleases(db, down, now)).toBe(0);
    expect(await tellReleases(db, down, new Date("2026-12-26T12:17:00Z"))).toBe(1);
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });

  it("says nothing of a game that's late, and corrects its date", async () => {
    const ana = await insertUser(db);
    const late = await game("Late", "2026-12-25");
    const wrong = await game("Out years ago", "2026-12-24");
    const vague = await game("Some day", "2026-12-31");
    for (const { id } of [late, wrong, vague]) await wants(ana.id, id);
    const { ask } = steam({
      [late.app]: toCome("2027-02-14"),
      [wrong.app]: out("2023-03-03T17:00:00Z"),
      [vague.app]: out("2027-01-02T17:00:00Z"),
    });
    expect(await tellReleases(db, ask, now)).toBe(0);
    expect(await dateOf(late.id)).toBe("2027-02-14");
    expect(await dateOf(wrong.id)).toBe("2023-03-03");
    // One announced for the year came out in the first days of the next.
    expect(await tellReleases(db, ask, new Date("2027-01-02T18:17:00Z"))).toBe(1);
    expect(await dateOf(vague.id)).toBe("2027-01-02");
    expect(await told(ana.id)).toEqual(["Some day"]);
  });

  it("counts for the email and goes with the player's data and the game", async () => {
    const ana = await insertUser(db);
    const hades = await game("Hades II", "2026-12-25");
    await wants(ana.id, hades.id);
    await tellReleases(db, steam({ [hades.app]: out("2026-12-25T18:00:00Z") }).ask, now);
    const since = new Date(Date.now() - 86_400_000);
    expect(await summarizeUnread(db, ana.id, { since, community: false })).toMatchObject({
      releases: 1,
      likes: 0,
    });
    const data = await exportAccountData(db, ana.id);
    expect(data.notifications).toMatchObject([
      { kind: "release", from: null, game: { title: "Hades II", slug: hades.slug } },
    ]);
    await db.delete(games).where(eq(games.id, hades.id));
    expect(await db.select().from(notifications)).toEqual([]);
  });
});
