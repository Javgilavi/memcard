import { dailyChallenges, dailyProgress, dailyReminders } from "@memcard/db/schema";
import { createTestDb, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addPushDevice,
  type DailyNudge,
  exportAccountData,
  getDailyReminder,
  listPushDevices,
  moveDailyReminder,
  type PushDevice,
  remindDaily,
  setDailyReminder,
  stopDailyReminder,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const LONG_AGO = new Date("2026-11-01T12:00:00Z");

/** A player who asked for it a while ago and has notifications on, in a browser of that name. */
async function reminded(name: string, timeZone = "Europe/Madrid", since = LONG_AGO) {
  const { id } = await insertUser(db);
  await setDailyReminder(db, id, timeZone, since);
  await addPushDevice(
    db,
    id,
    { name, endpoint: `https://push.example.test/${name}`, p256dh: "key", auth: "secret" },
    since,
  );
  return id;
}

const puzzleOf = (day: string) =>
  db
    .insert(dailyChallenges)
    .values({ day, kind: "wordle", answer: "LEVEL", subject: "word" })
    .onConflictDoNothing();

async function finished(userId: string, ...days: string[]) {
  for (const day of days) {
    await puzzleOf(day);
    const completedAt = new Date(`${day}T10:00:00Z`);
    await db.insert(dailyProgress).values({ day, userId, points: 60, completedAt });
  }
}

/** Runs it at a time, and says who heard what. */
async function run(at: string, result: "sent" | "gone" | "failed" = "sent") {
  const heard: Record<string, DailyNudge> = {};
  const send = async (device: PushDevice, nudge: DailyNudge) => {
    heard[device.endpoint.split("/").at(-1) ?? ""] = nudge;
    return result;
  };
  await remindDaily(db, { community: true, send, now: new Date(at) });
  return heard;
}

describe("the daily puzzle's reminder", () => {
  it("comes once, in the evening where the player lives", async () => {
    const [ana, ben] = [await reminded("madrid"), await reminded("tokyo", "Asia/Tokyo")];
    await finished(ana, "2026-12-08", "2026-12-09");
    await finished(ben, "2026-12-07");

    // 18:17 in Madrid, and 2:17 at night in Tokyo.
    expect(await run("2026-12-10T17:17:00Z")).toEqual({});
    const nudge = { day: "2026-12-10", streak: 2, unread: 0 };
    expect(await run("2026-12-10T18:17:00Z")).toEqual({ madrid: nudge });
    expect(await run("2026-12-10T19:17:00Z")).toEqual({});
    // 19:17 in Tokyo is still the morning of the same puzzle in Madrid.
    await finished(ben, "2026-12-09");
    expect(await run("2026-12-11T10:17:00Z")).toEqual({
      tokyo: { day: "2026-12-11", streak: 0, unread: 0 },
    });
    expect(Object.keys(await run("2026-12-11T18:17:00Z"))).toEqual(["madrid"]);
  });

  it("makes up for an hour in which the job didn't run, but not at night", async () => {
    const ana = await reminded("madrid");
    await finished(ana, "2026-12-08", "2026-12-09");
    expect(Object.keys(await run("2026-12-10T20:59:00Z"))).toEqual(["madrid"]);
    expect(await run("2026-12-11T21:00:00Z")).toEqual({});
  });

  it("isn't for who has finished the puzzle, or has nowhere to hear it", async () => {
    const [ana, ben] = [await reminded("ana"), await reminded("ben")];
    await finished(ana, "2026-12-09", "2026-12-10");
    // Started isn't finished.
    await finished(ben, "2026-12-09");
    await db.insert(dailyProgress).values({ day: "2026-12-10", userId: ben, guesses: ["Hades"] });
    const { id: cleo } = await insertUser(db);
    await setDailyReminder(db, cleo, "Europe/Madrid", LONG_AGO);
    await finished(cleo, "2026-12-09");
    expect(Object.keys(await run("2026-12-10T18:17:00Z"))).toEqual(["ben"]);
    const [row] = await db.select().from(dailyReminders).where(eq(dailyReminders.userId, cleo));
    expect(row?.remindedAt).toBeNull();
  });

  it("goes quiet when they stop playing, until they're back", async () => {
    const ana = await reminded("ana");
    await finished(ana, "2026-12-07");
    expect(Object.keys(await run("2026-12-10T18:17:00Z"))).toEqual(["ana"]);
    expect(await run("2026-12-11T18:17:00Z")).toEqual({});
    await finished(ana, "2026-12-20");
    expect(Object.keys(await run("2026-12-21T18:17:00Z"))).toEqual(["ana"]);

    // Someone who has just asked for it hasn't stopped: they may not have started.
    await reminded("new", "Europe/Madrid", new Date("2026-12-20T09:00:00Z"));
    expect(Object.keys(await run("2026-12-22T18:17:00Z")).sort()).toEqual(["ana", "new"]);
    expect(Object.keys(await run("2026-12-23T18:17:00Z"))).toEqual(["ana"]);
  });

  it("forgets a browser that no longer listens", async () => {
    const ana = await reminded("ana");
    await finished(ana, "2026-12-09");
    expect(Object.keys(await run("2026-12-10T18:17:00Z", "gone"))).toEqual(["ana"]);
    expect(await listPushDevices(db, ana)).toEqual([]);
  });

  it("is the player's to turn on, move and turn off, and part of their data", async () => {
    const { id: ana } = await insertUser(db);
    expect(await getDailyReminder(db, ana)).toBeNull();
    // Moving doesn't turn it on.
    await moveDailyReminder(db, ana, "Asia/Tokyo");
    expect(await getDailyReminder(db, ana)).toBeNull();

    await setDailyReminder(db, ana, "Nowhere/Atall");
    expect((await getDailyReminder(db, ana))?.timeZone).toBe("UTC");
    await setDailyReminder(db, ana, "Europe/Madrid");
    await moveDailyReminder(db, ana, "Asia/Tokyo");
    await moveDailyReminder(db, ana, "'; drop table users");
    expect((await exportAccountData(db, ana)).dailyReminder?.timeZone).toBe("Asia/Tokyo");

    await stopDailyReminder(db, ana);
    expect(await getDailyReminder(db, ana)).toBeNull();
  });
});
