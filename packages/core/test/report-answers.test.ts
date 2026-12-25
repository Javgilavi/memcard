import {
  contentReports,
  emailDigests,
  moderationNotices,
  userSuspensions,
} from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addComment,
  appealDecision,
  countModerationWork,
  countUnread,
  createCommunityReply,
  createCommunityThread,
  createList,
  exportAccountData,
  getDecision,
  getReportAnswer,
  type InboxItem,
  inboxIds,
  listCommentReports,
  listCommunityReports,
  listContentReports,
  listInbox,
  logSave,
  type ModeratorReminder,
  markInboxRead,
  moderateCommentReport,
  moderateCommunityReport,
  moderateContentReport,
  remindModerators,
  reportComment,
  reportCommunityContent,
  reportProfile,
  reportReview,
  reportShelf,
  requireEmailVerification,
  summarizeUnread,
  suspendUser,
  undoDecision,
  updateList,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

/** A writer, two readers who report, and a moderator. */
async function cast() {
  const [writer, ana, ben, mod] = await Promise.all([
    insertUser(db, { handle: "writer" }),
    insertUser(db, { handle: "ana" }),
    insertUser(db, { handle: "ben" }),
    insertUser(db, { handle: "mod", role: "admin" }),
  ]);
  return { writer, ana, ben, mod };
}

async function reviewBy(userId: string, title = "Hades") {
  const game = await insertGame(db, { title });
  return logSave(db, userId, {
    gameId: game.id,
    review: { body: "Every run felt different.", hasSpoilers: false },
  });
}

const inbox = (userId: string) => listInbox(db, userId, { community: true });
const unread = (userId: string) => countUnread(db, userId, { community: true });
/** The first thing in someone's inbox, which has to be what was decided about their report. */
async function answerTo(userId: string) {
  const [item] = await inbox(userId);
  if (item?.kind !== "report") throw new Error("Expected an answer to a report");
  return item;
}

describe("telling whoever reported something what was decided", () => {
  it("tells everyone who reported it that it was hidden, and again if that's taken back", async () => {
    const { writer, ana, ben, mod } = await cast();
    const save = await reviewBy(writer.id);
    await reportReview(db, ana.id, save.id, { reason: "spam" });
    await reportReview(db, ben.id, save.id, { reason: "harassment" });
    const [report] = await listContentReports(db, mod.id);
    await moderateContentReport(db, mod.id, report!.id, "hide");

    for (const reader of [ana, ben]) {
      const item = await answerTo(reader.id);
      expect(item).toMatchObject({
        subject: "review",
        title: "Hades",
        outcome: "hidden",
        read: false,
      });
      expect(await getReportAnswer(db, reader.id, item.id)).toMatchObject({
        subject: "review",
        title: "Hades",
        path: `/saves/${save.id}`,
        outcome: "hidden",
      });
      await markInboxRead(db, reader.id, inboxIds([item]));
      expect(await unread(reader.id)).toBe(0);
    }
    // It's theirs to read, not the writer's or each other's.
    const { id } = await answerTo(ana.id);
    expect(await getReportAnswer(db, ben.id, id)).toBeNull();
    expect(await getReportAnswer(db, writer.id, id)).toBeNull();
    expect(await getReportAnswer(db, ana.id, "not-an-id")).toBeNull();

    const [notice] = await db.select().from(moderationNotices);
    await undoDecision(db, mod.id, notice!.id);
    for (const reader of [ana, ben]) {
      expect(await unread(reader.id)).toBe(1);
      expect(await inbox(reader.id)).toMatchObject([{ kind: "report", outcome: "restored" }]);
    }
  });

  it("tells only the reporter when their report is dismissed, who can report it again", async () => {
    const { writer, ana, ben, mod } = await cast();
    const save = await reviewBy(writer.id);
    await reportReview(db, ana.id, save.id, { reason: "spam" });
    await reportReview(db, ben.id, save.id, { reason: "spam" });
    const [first] = await listContentReports(db, mod.id);
    await moderateContentReport(db, mod.id, first!.id, "dismiss");

    expect(await inbox(ana.id)).toMatchObject([{ kind: "report", outcome: "kept" }]);
    expect(await inbox(ben.id)).toEqual([]);
    expect(await inbox(writer.id)).toEqual([]);

    const details = "It's the same ad they post on every game.";
    await reportReview(db, ana.id, save.id, { reason: "spam", details });
    expect(await listContentReports(db, mod.id)).toMatchObject([
      { reporterHandle: "ben", details: "" },
      { reporterHandle: "ana", details },
    ]);
  });

  it("covers shelves, profiles, comments and discussions", async () => {
    const { writer, ana, mod } = await cast();
    const save = await reviewBy(ana.id, "Celeste");
    const shelf = await createList(db, writer.id, { title: "Rude shelf", description: "" });
    const body = { body: "Rude words", hasSpoilers: false };
    const onReview = await addComment(db, writer.id, { saveId: save.id }, body);
    const onShelf = await addComment(db, writer.id, { listId: shelf.id }, body);
    await reportShelf(db, ana.id, shelf.id, { reason: "harassment" });
    await reportProfile(db, ana.id, writer.id, { reason: "harassment" });
    await reportComment(db, ana.id, onReview.id, { reason: "harassment" });
    await reportComment(db, ana.id, onShelf.id, { reason: "other" });
    for (const { id } of await listContentReports(db, mod.id))
      await moderateContentReport(db, mod.id, id, "dismiss");
    for (const { id, saveId } of await listCommentReports(db, mod.id))
      await moderateCommentReport(db, mod.id, id, saveId ? "hide" : "dismiss");

    const game = await insertGame(db, { title: "Outer Wilds" });
    const discussion = {
      gameId: game.id,
      kind: "question" as const,
      body: "A body long enough to pass the length check.",
    };
    const spoiler = await createCommunityThread(db, writer.id, {
      ...discussion,
      title: "The ending, in the title",
      hasSpoilers: true,
    });
    const open = await createCommunityThread(db, writer.id, {
      ...discussion,
      title: "Where do I start?",
    });
    const reply = await createCommunityReply(db, writer.id, open.id, { body: "Rude reply" });
    await reportCommunityContent(db, ana.id, spoiler.id, null, { reason: "spoiler" });
    await reportCommunityContent(db, ana.id, open.id, reply.id, { reason: "spam" });
    for (const { id, replyId } of await listCommunityReports(db, mod.id))
      await moderateCommunityReport(db, mod.id, id, replyId ? "lock" : "hide");

    const items = (await inbox(ana.id)).filter((item) => item.kind === "report");
    const told = await Promise.all(items.map(({ id }) => getReportAnswer(db, ana.id, id)));
    expect(told.map((a) => [a?.subject, a?.title, a?.outcome, a?.path])).toEqual(
      expect.arrayContaining([
        ["shelf", "Rude shelf", "kept", `/u/writer/shelves/${shelf.id}`],
        ["profile", "@writer", "kept", "/u/writer"],
        ["comment", "Celeste", "hidden", `/saves/${save.id}#comments`],
        ["shelf_comment", "Rude shelf", "kept", `/u/writer/shelves/${shelf.id}#comments`],
        ["thread", null, "hidden", `/community/${spoiler.id}`],
        ["reply", "Where do I start?", "locked", `/community/${open.id}#reply-${reply.id}`],
      ]),
    );
    expect(told).toHaveLength(6);
    // The comment on her own review was one of them, and it's hidden: no other news.
    expect(await unread(ana.id)).toBe(6);
  });

  it("doesn't tell the name of a shelf made private since", async () => {
    const { writer, ana, mod } = await cast();
    const shelf = await createList(db, writer.id, { title: "Not so secret", description: "" });
    const comment = await addComment(
      db,
      writer.id,
      { listId: shelf.id },
      { body: "Rude words", hasSpoilers: false },
    );
    await reportShelf(db, ana.id, shelf.id, { reason: "other" });
    await reportComment(db, ana.id, comment.id, { reason: "other" });
    await updateList(db, writer.id, shelf.id, {
      title: "Secret",
      description: "",
      isPrivate: true,
    });
    const [report] = await listContentReports(db, mod.id);
    const [commentReport] = await listCommentReports(db, mod.id);
    await moderateContentReport(db, mod.id, report!.id, "hide");
    await moderateCommentReport(db, mod.id, commentReport!.id, "hide");

    expect((await inbox(ana.id)).map((item) => "title" in item && item.title)).toEqual([
      null,
      null,
    ]);
    // Its owner knows what it's called.
    expect((await inbox(writer.id)).map((item) => "title" in item && item.title)).toEqual([
      "Secret",
      "Secret",
    ]);
  });

  it("doesn't tell a moderator about their own decision", async () => {
    const { writer, mod } = await cast();
    const save = await reviewBy(writer.id);
    await reportReview(db, mod.id, save.id, { reason: "spam" });
    const [report] = await listContentReports(db, mod.id);
    await moderateContentReport(db, mod.id, report!.id, "hide");
    expect(await inbox(mod.id)).toEqual([]);
  });

  it("goes in the weekly email and the data export, and away with the writer's account", async () => {
    const { writer, ana, mod } = await cast();
    const save = await reviewBy(writer.id);
    const details = "It copies a review from a magazine.";
    await reportReview(db, ana.id, save.id, { reason: "other", details });
    const [report] = await listContentReports(db, mod.id);
    await moderateContentReport(db, mod.id, report!.id, "dismiss");

    const since = new Date(Date.now() - 86_400_000);
    const week = { since, community: true };
    expect(await summarizeUnread(db, ana.id, week)).toMatchObject({ answers: 1, notices: 0 });
    const later = { since: new Date(Date.now() + 60_000), community: true };
    expect(await summarizeUnread(db, ana.id, later)).toMatchObject({ answers: 0 });

    const data = await exportAccountData(db, ana.id);
    expect(data.reports).toMatchObject([{ kind: "review", reason: "other", details }]);
    expect(data.reportAnswers).toMatchObject([
      { subject: "review", title: "Hades", outcome: "kept" },
    ]);
    // Nothing about who reported them.
    expect(JSON.stringify(await exportAccountData(db, writer.id))).not.toContain("magazine");
  });
});

describe("something illegal", () => {
  it("needs the reporter to say why, and the moderators too", async () => {
    const { writer, ana, mod } = await cast();
    const save = await reviewBy(writer.id);
    await expect(
      reportReview(db, ana.id, save.id, { reason: "illegal", details: " bad " }),
    ).rejects.toMatchObject({ code: "invalid", fields: { details: "Tell us why it's illegal" } });
    await expect(
      reportReview(db, ana.id, save.id, { reason: "other", details: "a".repeat(1001) }),
    ).rejects.toMatchObject({ code: "invalid", fields: { details: expect.any(String) } });
    const details = "It has my home address in it.";
    await reportReview(db, ana.id, save.id, { reason: "illegal", details: `  ${details} ` });

    const [report] = await listContentReports(db, mod.id);
    expect(report).toMatchObject({ reason: "illegal", details });
    await expect(moderateContentReport(db, mod.id, report!.id, "hide")).rejects.toMatchObject({
      code: "invalid",
      fields: { note: expect.stringContaining("which law") },
    });
    // Nothing changed.
    expect(await listContentReports(db, mod.id)).toHaveLength(1);
    expect(await inbox(writer.id)).toEqual([]);

    const note = "It has someone's address: data protection law doesn't allow that.";
    await moderateContentReport(db, mod.id, report!.id, "hide", note);
    const [told] = await inbox(writer.id);
    expect(told).toMatchObject({ kind: "moderation", reason: "illegal" });
    expect(await getDecision(db, writer.id, told!.id)).toMatchObject({ note });
    // What the reporter wrote stays with the moderators.
    const theirs = await exportAccountData(db, writer.id);
    expect(theirs.moderation).toMatchObject([{ reason: "illegal", note }]);
    expect(JSON.stringify(theirs)).not.toContain("home address");
  });

  it("also for comments, discussions and suspensions", async () => {
    const { writer, ana, mod } = await cast();
    const save = await reviewBy(ana.id);
    const comment = await addComment(
      db,
      writer.id,
      { saveId: save.id },
      { body: "Rude words", hasSpoilers: false },
    );
    const game = await insertGame(db, { title: "Outer Wilds" });
    const thread = await createCommunityThread(db, writer.id, {
      gameId: game.id,
      kind: "question",
      title: "Where do I download it?",
      body: "A body long enough to pass the length check.",
    });
    const illegal = { reason: "illegal", details: "It links to a pirated copy." };
    await reportComment(db, ana.id, comment.id, illegal);
    await reportCommunityContent(db, ana.id, thread.id, null, illegal);
    const [onComment] = await listCommentReports(db, mod.id);
    const [onThread] = await listCommunityReports(db, mod.id);
    expect([onComment, onThread]).toMatchObject([illegal, illegal]);
    const needed = { code: "invalid", fields: { note: expect.any(String) } };
    await expect(moderateCommentReport(db, mod.id, onComment!.id, "hide")).rejects.toMatchObject(
      needed,
    );
    await expect(moderateCommunityReport(db, mod.id, onThread!.id, "hide")).rejects.toMatchObject(
      needed,
    );
    await expect(
      suspendUser(db, mod.id, writer.id, { reason: "illegal", days: 7 }),
    ).rejects.toMatchObject(needed);

    const note = "Copyright law: it links to a pirated copy.";
    await moderateCommentReport(db, mod.id, onComment!.id, "hide", note);
    await moderateCommunityReport(db, mod.id, onThread!.id, "hide", note);
    await suspendUser(db, mod.id, writer.id, { reason: "illegal", days: 7, note });
    const told = await inbox(writer.id);
    expect(told).toHaveLength(3);
    for (const { id } of told)
      expect(await getDecision(db, writer.id, id)).toMatchObject({ reason: "illegal", note });
    expect(await db.select().from(userSuspensions)).toMatchObject([{ note }]);
  });
});

describe("telling moderators that something waits", () => {
  const morning = (day: number) => new Date(Date.UTC(2026, 11, day, 8, 17));

  /** Runs the reminders and returns what was sent, and the run's result. */
  async function run(now: Date, options: { fail?: boolean } = {}) {
    const sent: ModeratorReminder[] = [];
    const result = await remindModerators(
      db,
      async (reminder) => {
        if (options.fail) throw new Error("The provider is down");
        sent.push(reminder);
      },
      now,
    );
    return { sent, result };
  }

  /** Reports a review as if it had happened at `at`. */
  async function reportAt(reporterId: string, writerId: string, at: Date, title: string) {
    const save = await reviewBy(writerId, title);
    await reportReview(db, reporterId, save.id, { reason: "spam" });
    await db
      .update(contentReports)
      .set({ createdAt: at })
      .where(eq(contentReports.saveId, save.id));
    return save;
  }

  it("writes when something arrived, once a day at most, and again a week later", async () => {
    const { writer, ana, mod } = await cast();
    expect((await run(morning(1))).sent).toEqual([]);

    const first = new Date(Date.UTC(2026, 11, 1, 20));
    await reportAt(ana.id, writer.id, first, "Hades");
    expect((await run(morning(2))).sent).toEqual([{ email: mod.email, waiting: 1, oldest: first }]);
    // Again the same day: not twice.
    await reportAt(ana.id, writer.id, new Date(Date.UTC(2026, 11, 2, 9)), "Celeste");
    expect((await run(new Date(Date.UTC(2026, 11, 2, 12)))).sent).toEqual([]);
    // The next day: that second one is news.
    expect((await run(morning(3))).sent).toMatchObject([{ waiting: 2, oldest: first }]);
    // Nothing new: quiet, until a week has passed.
    for (const day of [4, 5, 8, 9]) expect((await run(morning(day))).sent).toEqual([]);
    expect((await run(morning(10))).sent).toMatchObject([{ waiting: 2 }]);
    // All decided: nothing to say.
    for (const { id } of await listContentReports(db, mod.id))
      await moderateContentReport(db, mod.id, id, "dismiss");
    expect((await run(morning(20))).sent).toEqual([]);
    // It didn't turn the weekly email on.
    expect(await db.select().from(emailDigests)).toMatchObject([{ userId: mod.id, weekly: false }]);
  });

  it("only writes to moderators with a confirmed address, and tries again after a failure", async () => {
    const { writer, ana, mod } = await cast();
    const newMod = await insertUser(db, { role: "admin", emailVerified: false });
    await requireEmailVerification(db, newMod.id);
    await reportAt(ana.id, writer.id, new Date(Date.UTC(2026, 11, 1)), "Hades");

    const down = await run(morning(2), { fail: true });
    expect(down.result).toEqual({ sent: 0, failed: 1 });
    const { sent, result } = await run(new Date(Date.UTC(2026, 11, 2, 9)));
    expect(sent.map((reminder) => reminder.email)).toEqual([mod.email]);
    expect(result).toEqual({ sent: 1, failed: 0 });
  });

  it("two runs at once write once", async () => {
    const { writer, ana } = await cast();
    await reportAt(ana.id, writer.id, new Date(Date.UTC(2026, 11, 1)), "Hades");
    const runs = await Promise.all([run(morning(2)), run(morning(2)), run(morning(2))]);
    expect(runs.flatMap(({ sent }) => sent)).toHaveLength(1);
  });

  it("counts appeals, but not a moderator's own", async () => {
    const { writer, ana, mod } = await cast();
    const other = await insertUser(db, { role: "admin" });
    const save = await reviewBy(mod.id);
    await reportReview(db, ana.id, save.id, { reason: "spam" });
    const [report] = await listContentReports(db, other.id);
    await moderateContentReport(db, other.id, report!.id, "hide");
    const [told] = (await inbox(mod.id)) as [InboxItem];
    await appealDecision(db, mod.id, told.id, { appeal: "It isn't an ad, only my opinion." });

    expect(await countModerationWork(db, mod.id)).toBe(0);
    expect(await countModerationWork(db, other.id)).toBe(1);
    expect(await countModerationWork(db, writer.id)).toBe(0);
    const { sent } = await run(new Date());
    expect(sent.map((reminder) => reminder.email)).toEqual([other.email]);
  });
});
