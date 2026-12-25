import { pushDevices, reviews } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addPushDevice,
  claimPushDevice,
  exportAccountData,
  follow,
  inboxIds,
  likeReview,
  listContentReports,
  listInbox,
  listPushDevices,
  logSave,
  MAX_PUSH_DEVICES,
  markInboxRead,
  moderateContentReport,
  type PushDevice,
  type PushNews,
  pushNews,
  removeAllPushDevices,
  removePushDevice,
  reportReview,
  secureResetAccount,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const HOUR = 60 * 60 * 1000;
/** Turned on a minute ago, so whatever a test does next is news. */
const turnOn = (userId: string, name: string, at = new Date(Date.now() - 60_000)) =>
  addPushDevice(
    db,
    userId,
    { name, endpoint: `https://push.example.test/${name}`, p256dh: "key", auth: "secret" },
    at,
  );

async function reviewed(authorId: string) {
  const game = await insertGame(db, { title: "Hades" });
  return logSave(db, authorId, {
    gameId: game.id,
    rating: 8,
    review: { body: "Every run felt different.", hasSpoilers: false },
  });
}

/** Runs it, and says what each device was told: the kinds of news, and how many are unread. */
async function run(result: "sent" | "gone" | "failed" = "sent", now = new Date()) {
  const heard: Record<string, [string[], number]> = {};
  const send = async (device: PushDevice, news: PushNews) => {
    const name = device.endpoint.split("/").at(-1) ?? "";
    heard[name] = [news.items.map((item) => item.kind), news.unread];
    return result;
  };
  const told = await pushNews(db, { community: true, send, now });
  return { heard, told };
}

describe("telling devices what's new", () => {
  it("tells each of a player's devices once", async () => {
    const [ana, ben, cleo] = [await insertUser(db), await insertUser(db), await insertUser(db)];
    const save = await reviewed(ana.id);
    await turnOn(ana.id, "phone");
    await turnOn(ana.id, "laptop");
    await turnOn(cleo.id, "tablet");
    expect(await run()).toEqual({ heard: {}, told: { sent: 0, gone: 0, failed: 0 } });

    await likeReview(db, ben.id, save.id);
    expect(await run()).toEqual({
      heard: { phone: [["review_like"], 1], laptop: [["review_like"], 1] },
      told: { sent: 2, gone: 0, failed: 0 },
    });
    expect((await run()).heard).toEqual({});

    // Only what came since, with everything unread counted.
    await follow(db, ben.id, ana.id);
    await follow(db, cleo.id, ana.id);
    expect((await run()).heard).toEqual({
      phone: [["follow", "follow"], 3],
      laptop: [["follow", "follow"], 3],
    });
  });

  it("keeps quiet about what came before, was already read or was hidden", async () => {
    const [ana, ben, cleo] = [await insertUser(db), await insertUser(db), await insertUser(db)];
    const save = await reviewed(ana.id);
    await follow(db, ben.id, ana.id);
    await turnOn(ana.id, "phone", new Date());
    expect((await run()).heard).toEqual({});

    await follow(db, cleo.id, ana.id);
    await markInboxRead(db, ana.id, inboxIds(await listInbox(db, ana.id, { community: true })));
    expect((await run()).heard).toEqual({});

    await likeReview(db, ben.id, save.id);
    await db.update(reviews).set({ isHidden: true }).where(eq(reviews.saveId, save.id));
    expect((await run()).heard).toEqual({});
  });

  it("tells what moderators decided, to whoever wrote it and to whoever reported it", async () => {
    const [ana, ben] = [await insertUser(db), await insertUser(db)];
    const moderator = await insertUser(db, { role: "admin" });
    const save = await reviewed(ana.id);
    await turnOn(ana.id, "writer");
    await turnOn(ben.id, "reporter");
    await reportReview(db, ben.id, save.id, { reason: "spam" });
    const [report] = await listContentReports(db, moderator.id);
    await moderateContentReport(db, moderator.id, report!.id, "hide");
    expect((await run()).heard).toEqual({
      writer: [["moderation"], 1],
      reporter: [["report"], 1],
    });
  });

  it("tries again when it fails, for a day", async () => {
    const [ana, ben, cleo] = [await insertUser(db), await insertUser(db), await insertUser(db)];
    await turnOn(ana.id, "phone");
    await follow(db, ben.id, ana.id);
    expect((await run("failed")).told).toEqual({ sent: 0, gone: 0, failed: 1 });
    // With whatever came meanwhile.
    await follow(db, cleo.id, ana.id);
    expect((await run("failed")).heard).toEqual({ phone: [["follow", "follow"], 2] });
    const tomorrow = new Date(Date.now() + 25 * HOUR);
    expect((await run("failed", tomorrow)).heard).toEqual({ phone: [["follow", "follow"], 2] });
    expect((await run("failed", tomorrow)).heard).toEqual({});
  });

  it("forgets a browser that no longer listens", async () => {
    const [ana, ben] = [await insertUser(db), await insertUser(db)];
    await turnOn(ana.id, "phone");
    await follow(db, ben.id, ana.id);
    expect((await run("gone")).told).toEqual({ sent: 0, gone: 1, failed: 0 });
    expect(await listPushDevices(db, ana.id)).toEqual([]);
  });

  it("tells it once however many run at the same time", async () => {
    const [ana, ben] = [await insertUser(db), await insertUser(db)];
    await turnOn(ana.id, "phone");
    await follow(db, ben.id, ana.id);
    const runs = await Promise.all([run(), run(), run(), run()]);
    expect(runs.reduce((sum, { told }) => sum + told.sent, 0)).toBe(1);
  });
});

describe("a player's devices", () => {
  const names = async (userId: string) =>
    (await listPushDevices(db, userId)).map(({ name }) => name);

  it("are theirs to turn off, and a browser belongs to whoever used it last", async () => {
    const [ana, ben] = [await insertUser(db), await insertUser(db)];
    const phone = await turnOn(ana.id, "phone", new Date(Date.now() - HOUR));
    await turnOn(ana.id, "laptop");
    expect(await names(ana.id)).toEqual(["laptop", "phone"]);
    await removePushDevice(db, ben.id, phone.id);
    expect(await names(ana.id)).toHaveLength(2);
    await removePushDevice(db, ana.id, phone.id);
    expect(await names(ana.id)).toEqual(["laptop"]);

    // Ben turns them on in Ana's laptop.
    const laptop = await turnOn(ben.id, "laptop");
    expect(await names(ana.id)).toEqual([]);
    expect(await names(ben.id)).toEqual(["laptop"]);
    // Signing in there again changes nothing for Ben, and stops them once Ana does.
    await claimPushDevice(db, ben.id, laptop.id);
    expect(await names(ben.id)).toEqual(["laptop"]);
    await claimPushDevice(db, ana.id, laptop.id);
    expect(await names(ben.id)).toEqual([]);
  });

  it("are up to ten: the oldest makes room", async () => {
    const ana = await insertUser(db);
    for (let n = 0; n <= MAX_PUSH_DEVICES; n++)
      await turnOn(ana.id, `device-${n}`, new Date(Date.now() - (20 - n) * HOUR));
    const kept = await names(ana.id);
    expect(kept).toHaveLength(MAX_PUSH_DEVICES);
    expect(kept.at(-1)).toBe("device-1");
  });

  it("stop with a new password, but for the one in use, and go in the data export", async () => {
    const ana = await insertUser(db);
    await turnOn(ana.id, "phone");
    const laptop = await turnOn(ana.id, "laptop");
    expect((await exportAccountData(db, ana.id)).notificationDevices).toHaveLength(2);
    await removeAllPushDevices(db, ana.id, laptop.id);
    expect((await exportAccountData(db, ana.id)).notificationDevices).toEqual([
      { name: "laptop", since: expect.any(Date) },
    ]);
    // Through "Forgot your password?", all of them.
    await secureResetAccount(db, ana.id);
    expect(await db.select().from(pushDevices)).toEqual([]);
  });
});
