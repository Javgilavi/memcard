import { contentReports, users } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addComment,
  addToList,
  countUnread,
  createCommunityReply,
  createCommunityThread,
  createList,
  exportAccountData,
  follow,
  getBadgeCounts,
  getDecision,
  getGameStats,
  getList,
  getSave,
  getUserCounts,
  inboxIds,
  likeReview,
  listCommentReports,
  listCommunityReports,
  listContentReports,
  listDiary,
  listFeed,
  listFrontPageReviews,
  listGameReviews,
  listInbox,
  listListsWithGame,
  listRecentShelves,
  listSitemapLists,
  listSitemapReviews,
  listUserLists,
  logSave,
  markInboxRead,
  moderateCommentReport,
  moderateCommunityReport,
  moderateContentReport,
  reportComment,
  reportCommunityContent,
  reportProfile,
  reportReview,
  reportShelf,
  updateSave,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const admin = () => insertUser(db, { role: "admin" });

async function reviewed(authorId: string, title = "Hades") {
  const game = await insertGame(db, { title });
  const save = await logSave(db, authorId, {
    gameId: game.id,
    rating: 9,
    review: { body: "Every run felt different.", hasSpoilers: false },
  });
  return { game, save };
}

async function shelf(ownerId: string) {
  const game = await insertGame(db, { title: "Balatro" });
  const list = await createList(db, ownerId, {
    title: "Rude shelf",
    description: "Something unkind",
  });
  await addToList(db, ownerId, list.id, game.id, "Jokers forever.");
  return { game, list };
}

describe("reporting reviews, shelves and profiles", () => {
  it("keeps one open report per person, with what it said when reported", async () => {
    const author = await insertUser(db, { handle: "writer" });
    const ana = await insertUser(db, { handle: "ana" });
    const ben = await insertUser(db);
    const mod = await admin();
    const { save } = await reviewed(author.id);

    await reportReview(db, ana.id, save.id, { reason: "spam" });
    await reportReview(db, ana.id, save.id, { reason: "harassment" });
    await reportReview(db, ben.id, save.id, { reason: "other" });
    await expect(reportReview(db, author.id, save.id, { reason: "spam" })).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(reportReview(db, ana.id, save.id, { reason: "rude" })).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(reportReview(db, ana.id, "not-an-id", { reason: "spam" })).rejects.toMatchObject({
      code: "not_found",
    });

    const reports = await listContentReports(db, mod.id);
    expect(reports).toHaveLength(2);
    expect(reports[0]).toMatchObject({
      kind: "review",
      reason: "spam",
      reporterHandle: "ana",
      author: "writer",
      game: "Hades",
      reported: "Every run felt different.",
      now: "Every run felt different.",
    });
  });

  it("snapshots a shelf's title, description and notes, and a profile's name, bio and picture", async () => {
    const owner = await insertUser(db, { name: "Rude", bio: "Mean bio", image: "preset:hero-1" });
    const ana = await insertUser(db);
    const mod = await admin();
    const { list } = await shelf(owner.id);

    await reportShelf(db, ana.id, list.id, { reason: "harassment" });
    await reportProfile(db, ana.id, owner.id, { reason: "harassment" });
    await expect(reportShelf(db, owner.id, list.id, { reason: "spam" })).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(reportProfile(db, owner.id, owner.id, { reason: "spam" })).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(reportProfile(db, ana.id, "nobody", { reason: "spam" })).rejects.toMatchObject({
      code: "not_found",
    });

    // Edited after the report: moderators see both versions.
    await db.update(users).set({ bio: "Nice now" }).where(eq(users.id, owner.id));
    const reports = await listContentReports(db, mod.id);
    expect(reports.map((r) => r.kind)).toEqual(["shelf", "profile"]);
    expect(reports[0]).toMatchObject({
      title: "Rude shelf",
      reported: "Rude shelf\nSomething unkind\nBalatro: Jokers forever.",
    });
    expect(reports[1]).toMatchObject({
      reported: "Rude\nMean bio",
      now: "Rude\nNice now",
      reportedImage: "preset:hero-1",
      image: "preset:hero-1",
    });
  });

  it("lets only moderators see and act on reports", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const { save } = await reviewed(author.id);
    await reportReview(db, ana.id, save.id, { reason: "spam" });
    const [report] = await db.select().from(contentReports);
    await expect(listContentReports(db, ana.id)).rejects.toMatchObject({ code: "forbidden" });
    await expect(moderateContentReport(db, author.id, report!.id, "dismiss")).rejects.toMatchObject(
      { code: "forbidden" },
    );
  });
});

describe("moderating reports", () => {
  it("dismissing closes that one report and tells nobody", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const mod = await admin();
    const { save } = await reviewed(author.id);
    await reportReview(db, ana.id, save.id, { reason: "spam" });
    await reportReview(db, ben.id, save.id, { reason: "spam" });
    const [first] = await listContentReports(db, mod.id);

    await moderateContentReport(db, mod.id, first!.id, "dismiss");
    expect(await listContentReports(db, mod.id)).toHaveLength(1);
    expect((await getSave(db, save.id))?.review).not.toBeNull();
    expect(await countUnread(db, author.id, { community: false })).toBe(0);
    await expect(moderateContentReport(db, mod.id, first!.id, "hide")).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("hides a review from pages, feeds, counts and the inbox, and tells its writer why", async () => {
    const author = await insertUser(db);
    const fan = await insertUser(db);
    const ana = await insertUser(db);
    const mod = await admin();
    const { game, save } = await reviewed(author.id);
    await follow(db, fan.id, author.id);
    await likeReview(db, fan.id, save.id);
    await reportReview(db, ana.id, save.id, { reason: "harassment" });
    await reportReview(db, fan.id, save.id, { reason: "spam" });
    expect((await getGameStats(db, game.id))?.reviewCount).toBe(1);

    const [report] = await listContentReports(db, mod.id);
    await moderateContentReport(db, mod.id, report!.id, "hide");

    // Every open report on it closes with it.
    expect(await listContentReports(db, mod.id)).toEqual([]);
    const page = await getSave(db, save.id);
    expect(page).toMatchObject({ review: null, reviewHidden: true, rating: 9 });
    expect(await listGameReviews(db, game.id)).toEqual([]);
    expect(await listFrontPageReviews(db)).toEqual([]);
    expect((await listFeed(db, fan.id))[0]?.review).toBeNull();
    expect((await listDiary(db, author.id))[0]?.review).toBeNull();
    expect((await getUserCounts(db, author.id)).reviews).toBe(0);
    expect((await getGameStats(db, game.id))?.reviewCount).toBe(0);
    expect(await listSitemapReviews(db)).toEqual([]);
    // Nobody can like or comment on it any more, and its like leaves the inbox.
    await expect(likeReview(db, ana.id, save.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(
      addComment(db, ana.id, { saveId: save.id }, { body: "Hello", hasSpoilers: false }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(reportReview(db, ana.id, save.id, { reason: "spam" })).rejects.toMatchObject({
      code: "not_found",
    });

    const inbox = await listInbox(db, author.id, { community: false });
    expect(inbox.map((item) => item.kind)).toEqual(["moderation", "follow"]);
    expect(inbox[0]).toMatchObject({
      kind: "moderation",
      subject: "review",
      reason: "harassment",
      title: "Hades",
      read: false,
    });
    expect(await getDecision(db, author.id, inbox[0]!.id)).toMatchObject({
      path: `/saves/${save.id}`,
    });
    // Without the new tables (previews), listings ignore hiding.
    expect(await listGameReviews(db, game.id, { safety: false })).toHaveLength(1);
    expect((await exportAccountData(db, author.id)).saves[0]?.review).toMatchObject({
      body: "Every run felt different.",
      hiddenByModerators: true,
    });
  });

  it("keeps a hidden review hidden when its writer clears it and writes it again", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const mod = await admin();
    const { game, save } = await reviewed(author.id);
    await reportReview(db, ana.id, save.id, { reason: "spam" });
    const [report] = await listContentReports(db, mod.id);
    await moderateContentReport(db, mod.id, report!.id, "hide");

    await updateSave(db, author.id, save.id, { review: null });
    expect(await db.select().from(contentReports)).toHaveLength(1);
    await updateSave(db, author.id, save.id, {
      review: { body: "Every run felt different.", hasSpoilers: false },
    });
    expect(await getSave(db, save.id)).toMatchObject({ review: null, reviewHidden: true });
    expect(await listGameReviews(db, game.id)).toEqual([]);
    expect((await getBadgeCounts(db, author.id)).reviews).toBe(0);
  });

  it("hides a shelf from everyone but its owner, and tells them", async () => {
    const owner = await insertUser(db, { handle: "owner" });
    const ana = await insertUser(db);
    const mod = await admin();
    const { game, list } = await shelf(owner.id);
    await reportShelf(db, ana.id, list.id, { reason: "spam" });
    const [report] = await listContentReports(db, mod.id);

    await moderateContentReport(db, mod.id, report!.id, "hide");
    expect(await getList(db, list.id)).toBeNull();
    expect(await getList(db, list.id, ana.id)).toBeNull();
    expect(await getList(db, list.id, owner.id)).toMatchObject({ isHidden: true });
    expect(await listUserLists(db, owner.id, ana.id)).toEqual([]);
    expect(await listUserLists(db, owner.id, owner.id)).toMatchObject([{ isHidden: true }]);
    expect(await listListsWithGame(db, game.id)).toEqual([]);
    expect(await listSitemapLists(db)).toEqual([]);
    expect(await listRecentShelves(db)).toEqual([]);
    await expect(reportShelf(db, ana.id, list.id, { reason: "spam" })).rejects.toMatchObject({
      code: "not_found",
    });
    const inbox = await listInbox(db, owner.id, { community: false });
    expect(inbox).toMatchObject([
      { kind: "moderation", subject: "shelf", reason: "spam", title: "Rude shelf" },
    ]);
    expect(await getDecision(db, owner.id, inbox[0]!.id)).toMatchObject({
      path: `/u/owner/shelves/${list.id}`,
    });
  });

  it("resets a profile's name, bio and picture to the defaults", async () => {
    const owner = await insertUser(db, {
      handle: "loud",
      name: "Rude name",
      bio: "Rude bio",
      image: "/media/avatars/x-0123456789ab.webp",
    });
    const ana = await insertUser(db);
    const mod = await admin();
    await reportProfile(db, ana.id, owner.id, { reason: "harassment" });
    const [report] = await listContentReports(db, mod.id);

    const result = await moderateContentReport(db, mod.id, report!.id, "hide");
    expect(result).toEqual({
      removedImage: "/media/avatars/x-0123456789ab.webp",
      ownerId: owner.id,
    });
    const [after] = await db.select().from(users).where(eq(users.id, owner.id));
    expect(after).toMatchObject({ name: "loud", bio: "", image: null });
    expect(await listInbox(db, owner.id, { community: false })).toMatchObject([
      { kind: "moderation", subject: "profile", reason: "harassment", title: null },
    ]);
  });

  it("tells writers when their comments, threads and replies are hidden", async () => {
    const author = await insertUser(db);
    const writer = await insertUser(db);
    const ana = await insertUser(db);
    const mod = await admin();
    const { save } = await reviewed(author.id, "Celeste");
    const comment = await addComment(
      db,
      writer.id,
      { saveId: save.id },
      {
        body: "Rude comment",
        hasSpoilers: false,
      },
    );
    await reportComment(db, ana.id, comment.id, { reason: "harassment" });
    const [commentReport] = await listCommentReports(db, mod.id);
    await moderateCommentReport(db, mod.id, commentReport!.id, "hide");

    const game = await insertGame(db, { title: "Outer Wilds" });
    const thread = await createCommunityThread(db, writer.id, {
      gameId: game.id,
      kind: "question",
      title: "A spoiler in the title",
      body: "A body long enough to pass the length check.",
      hasSpoilers: true,
    });
    const reply = await createCommunityReply(db, writer.id, thread.id, { body: "Rude reply" });
    await reportCommunityContent(db, ana.id, thread.id, reply.id, { reason: "spam" });
    await reportCommunityContent(db, ana.id, thread.id, null, { reason: "other" });
    for (const report of await listCommunityReports(db, mod.id))
      await moderateCommunityReport(db, mod.id, report.id, "hide");

    const notices = (await listInbox(db, writer.id, { community: false })).filter(
      (item) => item.kind === "moderation",
    );
    expect(notices.map((n) => [n.subject, n.reason, n.title])).toEqual(
      expect.arrayContaining([
        ["comment", "harassment", "Celeste"],
        ["reply", "spam", null],
        ["thread", "other", null],
      ]),
    );
    expect(notices).toHaveLength(3);
    expect(await countUnread(db, writer.id, { community: false })).toBe(3);

    // Read like the rest of the inbox.
    const items = await listInbox(db, writer.id, { community: false });
    await markInboxRead(db, writer.id, inboxIds(items));
    expect(await countUnread(db, writer.id, { community: false })).toBe(0);
    expect((await exportAccountData(db, writer.id)).moderation).toHaveLength(3);
  });
});
