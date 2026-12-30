import {
  emailDigests,
  gameGenres,
  genres,
  moderationNotices,
  reviews,
  saves,
} from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addSession,
  blockUser,
  buildWeeklyDigest,
  type DigestRecipient,
  digestUnsubscribeToken,
  digestWeekStart,
  exportAccountData,
  follow,
  getDigestPreference,
  likeReview,
  logSave,
  markInboxRead,
  readDigestUnsubscribeToken,
  requireEmailVerification,
  sendWeeklyDigests,
  setDigestPreference,
  setDigestPreferenceByToken,
  setStatus,
  setYearGoal,
  type WeeklyDigest,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const DAY = 24 * 60 * 60 * 1000;
const weekAgo = () => new Date(Date.now() - 7 * DAY);

/** A sender that records what it would have sent, and can be told to fail. */
function fakeSender(fail = false) {
  const sent: { to: DigestRecipient; digest: WeeklyDigest }[] = [];
  const send = async (to: DigestRecipient, digest: WeeklyDigest) => {
    if (fail) throw new Error("provider down");
    sent.push({ to, digest });
  };
  return { send, sent };
}

/** A subscriber whose friend just finished a game, so their digest has something in it. */
async function subscriberWithNews() {
  const reader = await insertUser(db);
  const friend = await insertUser(db);
  await setDigestPreference(db, reader.id, true);
  await follow(db, reader.id, friend.id);
  const game = await insertGame(db, { title: "Celeste" });
  await logSave(db, friend.id, { gameId: game.id, rating: 9, status: "finished" });
  return { reader, friend };
}

describe("the weekly email setting", () => {
  it("is off until the player turns it on", async () => {
    const user = await insertUser(db);
    expect(await getDigestPreference(db, user.id)).toBe(false);
    await setDigestPreference(db, user.id, true);
    expect(await getDigestPreference(db, user.id)).toBe(true);
    await setDigestPreference(db, user.id, false);
    expect(await getDigestPreference(db, user.id)).toBe(false);
  });

  it("is in the player's data export", async () => {
    const user = await insertUser(db);
    await setDigestPreference(db, user.id, true);
    const data = await exportAccountData(db, user.id);
    expect(data.weeklyEmail).toEqual({ on: true, lastSentAt: null });
  });
});

describe("unsubscribe links", () => {
  it("turn the email off without signing in, and back on", async () => {
    const user = await insertUser(db);
    await setDigestPreference(db, user.id, true);
    const token = digestUnsubscribeToken("secret", user.id);
    expect(readDigestUnsubscribeToken("secret", token)).toBe(user.id);
    expect(await setDigestPreferenceByToken(db, "secret", token, false)).toBe(true);
    expect(await getDigestPreference(db, user.id)).toBe(false);
    expect(await setDigestPreferenceByToken(db, "secret", token, true)).toBe(true);
    expect(await getDigestPreference(db, user.id)).toBe(true);
  });

  it("can't be forged or reused for someone else", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    await setDigestPreference(db, other.id, true);
    const token = digestUnsubscribeToken("secret", user.id);
    const [, signature] = token.split(".");
    const forged = `${Buffer.from(other.id).toString("base64url")}.${signature}`;
    expect(readDigestUnsubscribeToken("secret", forged)).toBeNull();
    expect(readDigestUnsubscribeToken("other-secret", token)).toBeNull();
    // A link signed before the secret was replaced still works.
    expect(readDigestUnsubscribeToken(["other-secret", "secret"], token)).toBe(user.id);
    for (const bad of ["", "abc", "a.b.c", `${token}x`])
      expect(readDigestUnsubscribeToken("secret", bad)).toBeNull();
    expect(await setDigestPreferenceByToken(db, "secret", forged, false)).toBe(false);
    expect(await getDigestPreference(db, other.id)).toBe(true);
  });
});

describe("what the digest says", () => {
  it("sums up the week's unread notifications and friends' saves", async () => {
    const { reader, friend } = await subscriberWithNews();
    const other = await insertGame(db, { title: "Hades" });
    const own = await logSave(db, reader.id, {
      gameId: other.id,
      review: { body: "Great.", hasSpoilers: false },
    });
    await likeReview(db, friend.id, own.id);
    await follow(db, friend.id, reader.id);
    await logSave(db, friend.id, {
      gameId: other.id,
      status: "playing",
      review: { body: "So far so good.", hasSpoilers: false },
    });
    await logSave(db, friend.id, { gameId: other.id, status: "playing" });

    const digest = await buildWeeklyDigest(db, reader.id, { since: weekAgo(), community: false });
    expect(digest?.unread).toEqual({
      likes: 1,
      comments: 0,
      follows: 1,
      steamFriends: 0,
      recommendations: 0,
      recommendationsPlayed: 0,
      playedWith: 0,
      releases: 0,
      sales: 0,
      years: 0,
      months: 0,
      badges: 0,
      community: 0,
      notices: 0,
      answers: 0,
    });
    expect(digest?.unreadTotal).toBe(2);
    expect(digest?.activityTotal).toBe(3);
    expect(digest?.activity.map((a) => [a.kind, a.game.title])).toEqual([
      ["played", "Hades"],
      ["reviewed", "Hades"],
      ["finished", "Celeste"],
    ]);
    expect(digest?.activity[2]).toMatchObject({ rating: 9, author: { handle: friend.handle } });
  });

  it("tells solo players what they did, how their goal goes, what comes out and what to play next", async () => {
    const now = new Date("2026-06-10T08:17:00Z");
    const build = () => buildWeeklyDigest(db, reader.id, { since, now, community: false });
    const since = new Date(now.getTime() - 7 * DAY);
    const reader = await insertUser(db);
    const made = (title: string, firstReleasedOn: string | null = null) =>
      insertGame(db, { title, popularity: 60, firstReleasedOn });
    const [celeste, hades, soon, later] = await Promise.all([
      made("Celeste"),
      made("Hades"),
      made("Out on Friday", "2026-06-12"),
      made("Out in a month", "2026-07-10"),
    ]);
    const like = await made("Like Celeste");
    const [genre] = await db.insert(genres).values({ slug: "platform", name: "P" }).returning();
    await db
      .insert(gameGenres)
      .values([celeste, like].map(({ id }) => ({ gameId: id, genreId: genre!.id })));
    await setYearGoal(db, reader.id, 2026, 10, now);
    // A goal, and something to play next, are no news by themselves.
    expect(await build()).toBeNull();

    // The day they were last written to was in that email.
    const dayOne = await logSave(db, reader.id, {
      gameId: celeste.id,
      rating: 10,
      startedOn: "2026-06-01",
      finishedOn: "2026-06-03",
    });
    await addSession(db, reader.id, dayOne.id, { playedOn: "2026-06-03", minutes: 600 });
    expect(await build()).toBeNull();

    await setStatus(db, reader.id, soon.id, "wishlist");
    await setStatus(db, reader.id, later.id, "wishlist");
    const quiet = await build();
    expect(quiet?.coming.map((game) => game.title)).toEqual(["Out on Friday"]);
    expect(quiet?.own).toEqual({ minutes: 0, played: [], finished: [] });

    const second = await logSave(db, reader.id, { gameId: hades.id, finishedOn: "2026-06-08" });
    await addSession(db, reader.id, second.id, { playedOn: "2026-06-05", minutes: 50 });
    await addSession(db, reader.id, second.id, { playedOn: "2026-06-08", minutes: 70 });
    await addSession(db, reader.id, dayOne.id, { playedOn: "2026-06-04", minutes: 30 });
    const digest = await build();
    expect(digest).toMatchObject({
      day: "2026-06-10",
      own: {
        minutes: 150,
        played: [{ title: "Hades" }, { title: "Celeste" }],
        finished: [{ title: "Hades" }],
      },
      goal: { year: 2026, target: 10, finished: 2 },
      unreadTotal: 0,
      activityTotal: 0,
    });
    expect(digest?.picks.map(({ game, because }) => [game.title, because.title])).toEqual([
      ["Like Celeste", "Celeste"],
    ]);
  });

  it("leaves out what's read, older than the week, imported, hidden or from someone blocked", async () => {
    const reader = await insertUser(db);
    const friend = await insertUser(db);
    const blocked = await insertUser(db);
    await follow(db, reader.id, friend.id);
    await follow(db, reader.id, blocked.id);
    const game = await insertGame(db);

    const old = await logSave(db, friend.id, { gameId: game.id });
    await db
      .update(saves)
      .set({ createdAt: new Date(Date.now() - 8 * DAY) })
      .where(eq(saves.id, old.id));
    const imported = await logSave(db, friend.id, { gameId: game.id });
    await db.update(saves).set({ importedAt: new Date() }).where(eq(saves.id, imported.id));
    const hidden = await logSave(db, friend.id, {
      gameId: game.id,
      status: "playing",
      review: { body: "Rude words.", hasSpoilers: false },
    });
    await db.update(reviews).set({ isHidden: true }).where(eq(reviews.saveId, hidden.id));
    await logSave(db, blocked.id, { gameId: game.id });
    await blockUser(db, reader.id, blocked.id);

    let digest = await buildWeeklyDigest(db, reader.id, { since: weekAgo(), community: false });
    // The save with a hidden review still counts as played, without its review.
    expect(digest?.activity.map((a) => a.kind)).toEqual(["played"]);
    expect(digest?.unreadTotal).toBe(0);

    await db.delete(saves).where(eq(saves.id, hidden.id));
    expect(
      await buildWeeklyDigest(db, reader.id, { since: weekAgo(), community: false }),
    ).toBeNull();

    // A moderators' note counts until it's read.
    await db
      .insert(moderationNotices)
      .values({ userId: reader.id, subject: "review", reason: "spam", title: "Game" });
    digest = await buildWeeklyDigest(db, reader.id, { since: weekAgo(), community: false });
    expect(digest?.unread.notices).toBe(1);
    const [notice] = await db.select().from(moderationNotices);
    await markInboxRead(db, reader.id, { own: [], community: [], notices: [notice!.id] });
    expect(
      await buildWeeklyDigest(db, reader.id, { since: weekAgo(), community: false }),
    ).toBeNull();
  });
});

describe("sending the digests", () => {
  it("weeks start on Monday, UTC", () => {
    expect(digestWeekStart(new Date("2026-10-16T12:00:00Z")).toISOString()).toBe(
      "2026-10-12T00:00:00.000Z",
    );
    expect(digestWeekStart(new Date("2026-10-12T00:00:00Z")).toISOString()).toBe(
      "2026-10-12T00:00:00.000Z",
    );
    expect(digestWeekStart(new Date("2026-10-18T23:59:00Z")).toISOString()).toBe(
      "2026-10-12T00:00:00.000Z",
    );
  });

  it("sends once a week to subscribers with news, and skips the rest", async () => {
    const { reader } = await subscriberWithNews();
    const quiet = await insertUser(db);
    await setDigestPreference(db, quiet.id, true);
    const notSubscribed = await insertUser(db);
    await follow(db, notSubscribed.id, (await insertUser(db)).id);

    const sender = fakeSender();
    const first = await sendWeeklyDigests(db, { ...sender, dailyLimit: 50, community: false });
    expect(first).toEqual({ sent: 1, skipped: 1, failed: 0, due: 0 });
    expect(sender.sent.map((s) => s.to.email)).toEqual([reader.email]);
    expect(sender.sent[0]?.digest.activityTotal).toBe(1);

    // Run again the same week (a retried cron): nobody is emailed twice.
    const again = await sendWeeklyDigests(db, { ...sender, dailyLimit: 50, community: false });
    expect(again).toEqual({ sent: 0, skipped: 0, failed: 0, due: 0 });
    expect(sender.sent).toHaveLength(1);
  });

  it("two runs at once still email each subscriber once", async () => {
    for (let i = 0; i < 6; i++) await subscriberWithNews();
    const sender = fakeSender();
    const runs = await Promise.all([
      sendWeeklyDigests(db, { ...sender, dailyLimit: 50, community: false, batchSize: 2 }),
      sendWeeklyDigests(db, { ...sender, dailyLimit: 50, community: false, batchSize: 2 }),
    ]);
    expect(runs[0].sent + runs[1].sent).toBe(6);
    expect(new Set(sender.sent.map((s) => s.to.userId)).size).toBe(6);
  });

  it("stops at the daily cap and carries the rest over to the next day", async () => {
    for (let i = 0; i < 5; i++) await subscriberWithNews();
    const sender = fakeSender();
    const monday = new Date("2026-10-12T09:00:00Z");
    // Make the friends' saves fall inside that week.
    await db.update(saves).set({ createdAt: new Date("2026-10-11T12:00:00Z") });

    const first = await sendWeeklyDigests(db, {
      ...sender,
      dailyLimit: 3,
      community: false,
      now: monday,
      batchSize: 2,
    });
    expect(first).toMatchObject({ sent: 3, due: 2 });
    // Later the same day the cap is still used up.
    const later = await sendWeeklyDigests(db, {
      ...sender,
      dailyLimit: 3,
      community: false,
      now: new Date(monday.getTime() + 6 * 60 * 60 * 1000),
    });
    expect(later).toMatchObject({ sent: 0, due: 2 });
    const tuesday = await sendWeeklyDigests(db, {
      ...sender,
      dailyLimit: 3,
      community: false,
      now: new Date(monday.getTime() + DAY),
    });
    expect(tuesday).toMatchObject({ sent: 2, due: 0 });
    expect(new Set(sender.sent.map((s) => s.to.userId)).size).toBe(5);
  });

  it("waits six days between emails, even across a week boundary", async () => {
    const { reader } = await subscriberWithNews();
    const sunday = new Date("2026-10-18T09:00:00Z");
    await db.update(saves).set({ createdAt: new Date("2026-10-17T12:00:00Z") });
    const sender = fakeSender();
    await sendWeeklyDigests(db, { ...sender, dailyLimit: 5, community: false, now: sunday });
    expect(sender.sent).toHaveLength(1);

    // Monday: a new week, but only a day since the last email.
    const monday = await sendWeeklyDigests(db, {
      ...sender,
      dailyLimit: 5,
      community: false,
      now: new Date(sunday.getTime() + DAY),
    });
    expect(monday.sent).toBe(0);
    // Saturday: six days on. Only news since Sunday's email counts, and there's none.
    const saturday = await sendWeeklyDigests(db, {
      ...sender,
      dailyLimit: 5,
      community: false,
      now: new Date(sunday.getTime() + 6 * DAY + 60_000),
    });
    expect(saturday).toMatchObject({ sent: 0, skipped: 1 });
    const [row] = await db.select().from(emailDigests).where(eq(emailDigests.userId, reader.id));
    expect(row?.sentAt?.toISOString()).toBe(sunday.toISOString());
  });

  it("gives the claim back when sending fails, so the next run tries again", async () => {
    const { reader } = await subscriberWithNews();
    const failing = fakeSender(true);
    const failed = await sendWeeklyDigests(db, { ...failing, dailyLimit: 5, community: false });
    expect(failed).toMatchObject({ sent: 0, failed: 1, due: 1 });

    const working = fakeSender();
    const retry = await sendWeeklyDigests(db, { ...working, dailyLimit: 5, community: false });
    expect(retry).toMatchObject({ sent: 1, failed: 0, due: 0 });
    expect(working.sent[0]?.to.userId).toBe(reader.id);
  });

  it("a failure mid-batch stops the run and gives every unused claim back", async () => {
    for (let i = 0; i < 4; i++) await subscriberWithNews();
    let calls = 0;
    const flaky = async () => {
      calls += 1;
      if (calls === 2) throw new Error("provider down");
    };
    const failed = await sendWeeklyDigests(db, {
      send: flaky,
      dailyLimit: 50,
      community: false,
      batchSize: 4,
    });
    expect(failed).toMatchObject({ sent: 1, failed: 1, due: 3 });
    expect(calls).toBe(2);

    const working = fakeSender();
    const retry = await sendWeeklyDigests(db, { ...working, dailyLimit: 50, community: false });
    expect(retry).toMatchObject({ sent: 3, failed: 0, due: 0 });
  });

  it("stops at the deadline mid-batch and gives the rest back for the next run", async () => {
    for (let i = 0; i < 3; i++) await subscriberWithNews();
    // A slow provider: each send takes a minute on a clock the test controls.
    let clock = Date.now();
    const now = vi.spyOn(Date, "now").mockImplementation(() => clock);
    let calls = 0;
    const slow = async () => {
      calls += 1;
      clock += 60_000;
    };
    try {
      const cut = await sendWeeklyDigests(db, {
        send: slow,
        dailyLimit: 50,
        community: false,
        batchSize: 3,
        deadline: clock + 40_000,
      });
      expect(cut).toMatchObject({ sent: 1, failed: 0, due: 2 });
      expect(calls).toBe(1);
    } finally {
      now.mockRestore();
    }

    const working = fakeSender();
    const next = await sendWeeklyDigests(db, { ...working, dailyLimit: 50, community: false });
    expect(next).toMatchObject({ sent: 2, due: 0 });
  });

  it("overlapping runs together stay under the daily cap", async () => {
    for (let i = 0; i < 6; i++) await subscriberWithNews();
    const sender = fakeSender();
    const options = { ...sender, dailyLimit: 3, community: false, batchSize: 3 };
    const runs = await Promise.all([
      sendWeeklyDigests(db, options),
      sendWeeklyDigests(db, options),
    ]);
    expect(runs[0].sent + runs[1].sent).toBe(3);
    expect(sender.sent).toHaveLength(3);
    const [after] = await Promise.all([sendWeeklyDigests(db, options)]);
    expect(after).toMatchObject({ sent: 0, due: 3 });
  });

  it("counts the cap by UTC day, so a late run doesn't eat the next day's", async () => {
    for (let i = 0; i < 4; i++) await subscriberWithNews();
    await db.update(saves).set({ createdAt: new Date("2026-10-12T00:30:00Z") });
    const sender = fakeSender();
    const options = { ...sender, dailyLimit: 2, community: false };
    await sendWeeklyDigests(db, { ...options, now: new Date("2026-10-12T08:55:00Z") });
    const nextDay = await sendWeeklyDigests(db, {
      ...options,
      now: new Date("2026-10-13T08:05:00Z"),
    });
    expect(nextDay).toMatchObject({ sent: 2, due: 0 });
  });

  it("goes only to verified addresses: a new account waits until it follows the link", async () => {
    const { reader: unverified } = await subscriberWithNews();
    const { reader: older } = await subscriberWithNews();
    await requireEmailVerification(db, unverified.id);
    const sender = fakeSender();
    const run = await sendWeeklyDigests(db, { ...sender, dailyLimit: 5, community: false });
    expect(run).toMatchObject({ sent: 1, skipped: 1 });
    expect(sender.sent.map((s) => s.to.userId)).toEqual([older.id]);
  });

  it("sends nothing to someone who unsubscribed", async () => {
    const { reader } = await subscriberWithNews();
    await setDigestPreferenceByToken(db, "s", digestUnsubscribeToken("s", reader.id), false);
    const sender = fakeSender();
    expect(await sendWeeklyDigests(db, { ...sender, dailyLimit: 5, community: false })).toEqual({
      sent: 0,
      skipped: 0,
      failed: 0,
      due: 0,
    });
  });
});
