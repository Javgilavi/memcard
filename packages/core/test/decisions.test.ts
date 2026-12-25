import { users } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addComment,
  addSession,
  answerAppeal,
  appealDecision,
  assertNotSuspended,
  blockUser,
  countModerationWork,
  countUnread,
  createCommunityReply,
  createCommunityThread,
  createList,
  deleteSave,
  exportAccountData,
  follow,
  forgetDeletedAccount,
  getCommunityThread,
  getDecision,
  getGameStats,
  getList,
  getPlayerRecord,
  getSave,
  getSuspension,
  importRows,
  inboxIds,
  likeList,
  likeReview,
  listAppeals,
  listCommentReports,
  listComments,
  listCommunityReports,
  listContentReports,
  listInbox,
  listSuspendedPlayers,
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
  suspendUser,
  toggleCommunityHelpful,
  undoDecision,
  unlikeReview,
  updateProfile,
  updateSave,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const DAY = 86_400_000;
const suspended = expect.objectContaining({ code: "suspended" });
const admin = (handle = "mod") => insertUser(db, { role: "admin", handle });

async function review(authorId: string, body = "Every run felt different.") {
  const game = await insertGame(db, { title: "Hades" });
  const { id } = await logSave(db, authorId, {
    gameId: game.id,
    rating: 9,
    review: { body, hasSpoilers: false },
  });
  return { game, id };
}

/** A review that was reported and hidden, with the notice its writer got. */
async function hiddenReview(modId: string) {
  const writer = await insertUser(db, { handle: "writer" });
  const reader = await insertUser(db);
  const { game, id } = await review(writer.id);
  await reportReview(db, reader.id, id, { reason: "harassment" });
  const [report] = await listContentReports(db, modId);
  await moderateContentReport(db, modId, report?.id ?? "", "hide");
  return { writer, reader, game, saveId: id, noticeId: await newestNotice(writer.id) };
}

async function newestNotice(userId: string) {
  const [item] = await listInbox(db, userId, { community: true });
  if (item?.kind !== "moderation") throw new Error("The newest item isn't from the moderators");
  return item.id;
}

describe("suspending an account", () => {
  it("stops everything that reaches other people, and leaves the diary alone", async () => {
    const mod = await admin();
    const player = await insertUser(db, { handle: "pest", name: "Pest" });
    const other = await insertUser(db);
    const mine = await review(player.id, "Fine words.");
    const theirs = await review(other.id);
    const shelf = await createList(db, other.id, { title: "Theirs" });
    const guide = await createCommunityThread(db, other.id, {
      gameId: theirs.game.id,
      kind: "guide",
      title: "Every hidden room",
      body: "A walk through each of the hidden rooms.",
    });
    await likeReview(db, player.id, theirs.id);

    await suspendUser(db, mod.id, player.id, { reason: "harassment", days: 7, note: "Be kind." });

    const thread = {
      gameId: theirs.game.id,
      kind: "debate",
      title: "A new discussion",
      body: "Something to talk about for a while.",
    };
    const profile = { name: "Pest", handle: "pest", bio: "" };
    for (const refused of [
      () => addComment(db, player.id, { saveId: theirs.id }, { body: "Hello", hasSpoilers: false }),
      () => createCommunityThread(db, player.id, thread),
      () => createCommunityReply(db, player.id, guide.id, { body: "Hello there" }),
      () => toggleCommunityHelpful(db, player.id, guide.id),
      () => createList(db, player.id, { title: "Mine" }),
      () => likeReview(db, player.id, theirs.id),
      () => likeList(db, player.id, shelf.id),
      () => follow(db, player.id, other.id),
      () => updateProfile(db, player.id, { ...profile, name: "Pesky" }),
      () => updateProfile(db, player.id, { ...profile, handle: "pesky" }),
      () => addSession(db, player.id, mine.id, { playedOn: "2026-12-01", note: "Read this" }),
      () =>
        logSave(db, player.id, {
          gameId: theirs.game.id,
          review: { body: "New words.", hasSpoilers: false },
        }),
      () =>
        updateSave(db, player.id, mine.id, {
          review: { body: "Other words.", hasSpoilers: false },
        }),
    ])
      await expect(refused()).rejects.toEqual(suspended);

    // An import brings everything but its reviews.
    const imported = await insertGame(db, { title: "Celeste" });
    expect(
      await importRows(db, player.id, [
        { gameId: imported.id, status: "finished", review: "Bought and sold." },
      ]),
    ).toMatchObject({ saved: 1, reviewsHeld: 1 });

    // The diary, with the review they already had, and what only they see.
    await logSave(db, player.id, { gameId: theirs.game.id, rating: 7 });
    await addSession(db, player.id, mine.id, { playedOn: "2026-12-01", minutes: 60 });
    await updateSave(db, player.id, mine.id, {
      finishedOn: "2026-12-02",
      review: { body: "Fine words.", hasSpoilers: false },
    });
    await updateSave(db, player.id, mine.id, { review: null });
    await createList(db, player.id, { title: "Mine alone", isPrivate: true });
    await updateProfile(db, player.id, profile);
    // Taking something back, and keeping others away.
    await unlikeReview(db, player.id, theirs.id);
    await blockUser(db, player.id, other.id);
    await reportReview(db, player.id, theirs.id, { reason: "spam" });
  });

  it("tells the player why and until when, and ends by itself", async () => {
    const mod = await admin();
    const player = await insertUser(db, { handle: "pest" });
    const now = new Date("2026-12-24T12:00:00Z");
    const until = new Date(now.getTime() + 7 * DAY);
    await suspendUser(db, mod.id, player.id, { reason: "spam", days: 7, note: "No ads." }, now);

    const noticeId = await newestNotice(player.id);
    expect(await getSuspension(db, player.id, now)).toEqual({ noticeId, until });
    expect(await getDecision(db, player.id, noticeId, now)).toMatchObject({
      subject: "account",
      reason: "spam",
      note: "No ads.",
      until,
      state: "decided",
      over: false,
      canAppeal: true,
    });
    expect(await listSuspendedPlayers(db, mod.id, now)).toMatchObject([
      { noticeId, handle: "pest", reason: "spam", until },
    ]);
    await expect(assertNotSuspended(db, player.id, now)).rejects.toEqual(suspended);

    const after = new Date(until.getTime() + 1);
    await assertNotSuspended(db, player.id, after);
    expect(await getSuspension(db, player.id, after)).toBeNull();
    expect(await listSuspendedPlayers(db, mod.id, after)).toEqual([]);
    expect(await getDecision(db, player.id, noticeId, after)).toMatchObject({
      over: true,
      canAppeal: false,
    });
    await expect(
      appealDecision(db, player.id, noticeId, { appeal: "It wasn't an ad." }, after),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("is for moderators only, never about one, and a new one replaces the last", async () => {
    const mod = await admin();
    const player = await insertUser(db);
    const input = { reason: "spam", days: null };
    await expect(suspendUser(db, player.id, mod.id, input)).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(suspendUser(db, mod.id, mod.id, input)).rejects.toMatchObject({ code: "invalid" });
    await expect(suspendUser(db, mod.id, "nobody", input)).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(
      suspendUser(db, mod.id, player.id, { reason: "spam", days: 3 }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(listSuspendedPlayers(db, player.id)).rejects.toMatchObject({ code: "forbidden" });

    await suspendUser(db, mod.id, player.id, input);
    const first = await newestNotice(player.id);
    expect(await getSuspension(db, player.id)).toMatchObject({ until: null });
    await appealDecision(db, player.id, first, { appeal: "That's too long for one ad." });
    await suspendUser(db, mod.id, player.id, { reason: "spam", days: 1 });
    const second = await getSuspension(db, player.id);
    expect(second?.until).toBeInstanceOf(Date);
    expect(await listSuspendedPlayers(db, mod.id)).toHaveLength(1);
    // The new one is the answer to the appeal, and can be appealed itself.
    expect(await listAppeals(db, mod.id)).toEqual([]);
    expect(await getDecision(db, player.id, first)).toMatchObject({
      state: "replaced",
      over: false,
      canAppeal: false,
    });
    expect(await getDecision(db, player.id, second?.noticeId ?? "")).toMatchObject({
      state: "decided",
      canAppeal: true,
    });
    expect(await listInbox(db, player.id, { community: true })).toMatchObject([
      { id: second?.noticeId, state: "decided", read: false },
      { id: first, state: "replaced" },
    ]);
  });

  it("that ran out keeps its place, and its appeal, when the account is suspended again", async () => {
    const mod = await admin();
    const player = await insertUser(db);
    const now = new Date();
    const before = new Date(now.getTime() - 2 * DAY);
    await suspendUser(db, mod.id, player.id, { reason: "spam", days: 1 }, before);
    const first = await newestNotice(player.id);
    await appealDecision(db, player.id, first, { appeal: "It wasn't an ad at all." }, before);
    await suspendUser(db, mod.id, player.id, { reason: "harassment", days: 7 }, now);
    expect(await getDecision(db, player.id, first)).toMatchObject({ state: "decided", over: true });
    expect(await listAppeals(db, mod.id)).toMatchObject([{ id: first }]);
    // Taking the first back leaves the second alone.
    await answerAppeal(db, mod.id, first, { decision: "undo" });
    expect(await getDecision(db, player.id, first)).toMatchObject({ state: "undone" });
    expect(await getSuspension(db, player.id)).not.toBeNull();
    await expect(assertNotSuspended(db, player.id)).rejects.toEqual(suspended);
  });

  it("can be lifted, and leaves nothing behind when the account goes", async () => {
    const mod = await admin();
    const player = await insertUser(db);
    await suspendUser(db, mod.id, player.id, { reason: "other", days: null });
    const noticeId = await newestNotice(player.id);
    await undoDecision(db, mod.id, noticeId);
    await assertNotSuspended(db, player.id);
    expect(await getSuspension(db, player.id)).toBeNull();
    expect(await getDecision(db, player.id, noticeId)).toMatchObject({
      state: "undone",
      over: false,
      canAppeal: false,
    });

    await suspendUser(db, mod.id, player.id, { reason: "other", days: null });
    await forgetDeletedAccount(db, player.id);
    await assertNotSuspended(db, player.id);
  });

  it("outlives the account of the moderator who decided it", async () => {
    const mod = await admin();
    const player = await insertUser(db, { handle: "pest" });
    await suspendUser(db, mod.id, player.id, { reason: "spam", days: null });
    await db.delete(users).where(eq(users.id, mod.id));
    await expect(assertNotSuspended(db, player.id)).rejects.toEqual(suspended);
    const record = await getPlayerRecord(db, (await admin("next")).id, "pest");
    expect(record?.decisions).toMatchObject([
      { subject: "account", moderator: null, inForce: true },
    ]);
  });
});

describe("appealing a decision", () => {
  it("is asked once, answered once, and comes back unread", async () => {
    const mod = await admin();
    const { writer, reader, saveId, noticeId } = await hiddenReview(mod.id);
    const inbox = await listInbox(db, writer.id, { community: true });
    await markInboxRead(db, writer.id, inboxIds(inbox));
    expect(await countUnread(db, writer.id, { community: true })).toBe(0);

    const appeal = "I was joking with a friend, nobody else.";
    await expect(appealDecision(db, reader.id, noticeId, { appeal })).rejects.toMatchObject({
      code: "not_found",
    });
    expect(await getDecision(db, reader.id, noticeId)).toBeNull();
    await expect(appealDecision(db, writer.id, noticeId, { appeal: "No." })).rejects.toMatchObject({
      code: "invalid",
    });
    await appealDecision(db, writer.id, noticeId, { appeal });
    await expect(appealDecision(db, writer.id, noticeId, { appeal })).rejects.toMatchObject({
      code: "conflict",
    });

    await expect(listAppeals(db, writer.id)).rejects.toMatchObject({ code: "forbidden" });
    expect(await listAppeals(db, mod.id)).toMatchObject([
      {
        id: noticeId,
        subject: "review",
        title: "Hades",
        reason: "harassment",
        handle: "writer",
        moderator: "mod",
        appeal,
        text: "Every run felt different.",
      },
    ]);
    expect(await countModerationWork(db, mod.id)).toBe(1);
    expect(await countModerationWork(db, writer.id)).toBe(0);

    await expect(answerAppeal(db, writer.id, noticeId, { decision: "undo" })).rejects.toMatchObject(
      { code: "forbidden" },
    );
    await answerAppeal(db, mod.id, noticeId, { decision: "keep", answer: "Even among friends." });
    await expect(answerAppeal(db, mod.id, noticeId, { decision: "undo" })).rejects.toMatchObject({
      code: "not_found",
    });
    expect(await listAppeals(db, mod.id)).toEqual([]);
    expect(await countModerationWork(db, mod.id)).toBe(0);
    expect((await getSave(db, saveId))?.review).toBeNull();
    expect(await getDecision(db, writer.id, noticeId)).toMatchObject({
      state: "kept",
      answer: "Even among friends.",
      canAppeal: false,
    });
    expect(await countUnread(db, writer.id, { community: true })).toBe(1);
    const [item] = await listInbox(db, writer.id, { community: true });
    expect(item).toMatchObject({ kind: "moderation", id: noticeId, state: "kept", read: false });
    expect(JSON.stringify(await getDecision(db, writer.id, noticeId))).not.toContain(mod.id);
    await markInboxRead(db, writer.id, inboxIds([item as NonNullable<typeof item>]));
    expect(await countUnread(db, writer.id, { community: true })).toBe(0);

    const data = await exportAccountData(db, writer.id);
    expect(data.moderation).toMatchObject([{ appeal, answer: "Even among friends." }]);
  });

  it("shows a hidden review again, and counts it", async () => {
    const mod = await admin();
    const { writer, game, saveId, noticeId } = await hiddenReview(mod.id);
    expect((await getGameStats(db, game.id))?.reviewCount).toBe(0);
    await appealDecision(db, writer.id, noticeId, { appeal: "It breaks no rule that I can see." });
    await answerAppeal(db, mod.id, noticeId, { decision: "undo", answer: "" });
    expect((await getSave(db, saveId))?.review?.body).toBe("Every run felt different.");
    expect((await getGameStats(db, game.id))?.reviewCount).toBe(1);
    expect(await getDecision(db, writer.id, noticeId)).toMatchObject({
      state: "undone",
      answer: null,
    });
  });

  it("shows hidden comments, shelves, discussions and replies again", async () => {
    const mod = await admin();
    const writer = await insertUser(db, { handle: "writer" });
    const reader = await insertUser(db);
    const { game, id: saveId } = await review(reader.id);
    const comment = await addComment(
      db,
      writer.id,
      { saveId },
      { body: "A comment", hasSpoilers: false },
    );
    const shelf = await createList(db, writer.id, { title: "A shelf", description: "Of mine" });
    const thread = await createCommunityThread(db, writer.id, {
      gameId: game.id,
      kind: "debate",
      title: "A discussion",
      body: "Something to talk about for a while.",
    });
    const theirThread = await createCommunityThread(db, reader.id, {
      gameId: game.id,
      kind: "debate",
      title: "Another discussion",
      body: "Something else to talk about for a while.",
    });
    const reply = await createCommunityReply(db, writer.id, theirThread.id, { body: "A reply" });

    await reportComment(db, reader.id, comment.id, { reason: "spam" });
    await reportShelf(db, reader.id, shelf.id, { reason: "spam" });
    await reportCommunityContent(db, reader.id, thread.id, null, { reason: "spam" });
    await reportCommunityContent(db, reader.id, theirThread.id, reply.id, { reason: "spam" });
    // Two people report the thread: hiding it answers both.
    await reportCommunityContent(db, (await insertUser(db)).id, thread.id, null, {
      reason: "other",
    });
    expect(await countModerationWork(db, mod.id)).toBe(5);
    const [commentReport] = await listCommentReports(db, mod.id);
    expect(commentReport?.author).toBe("writer");
    await moderateCommentReport(db, mod.id, commentReport?.id ?? "", "hide");
    const [shelfReport] = await listContentReports(db, mod.id);
    await moderateContentReport(db, mod.id, shelfReport?.id ?? "", "hide");
    const [threadReport, replyReport] = await listCommunityReports(db, mod.id);
    expect(threadReport).toMatchObject({
      author: "writer",
      body: "Something to talk about for a while.",
    });
    expect(replyReport).toMatchObject({ author: "writer", body: "A reply" });
    await moderateCommunityReport(db, mod.id, threadReport?.id ?? "", "hide");
    await moderateCommunityReport(db, mod.id, replyReport?.id ?? "", "hide");
    expect(await countModerationWork(db, mod.id)).toBe(0);

    expect(await listComments(db, { saveId })).toEqual([]);
    expect(await getList(db, shelf.id)).toBeNull();
    expect(await getCommunityThread(db, thread.id)).toBeNull();
    expect((await getCommunityThread(db, theirThread.id))?.replies).toEqual([]);

    const record = await getPlayerRecord(db, mod.id, "WRITER");
    expect(record?.player).toMatchObject({ handle: "writer", isModerator: false });
    expect(record?.decisions.map((d) => d.subject)).toEqual([
      "reply",
      "thread",
      "shelf",
      "comment",
    ]);
    for (const { id } of record?.decisions ?? [])
      await appealDecision(db, writer.id, id, { appeal: "Please look at this again." });
    const appeals = await listAppeals(db, mod.id);
    expect(appeals.map((a) => a.text)).toEqual([
      "A reply",
      "A discussion\nSomething to talk about for a while.",
      "A shelf\nOf mine",
      "A comment",
    ]);
    for (const { id } of appeals) await answerAppeal(db, mod.id, id, { decision: "undo" });

    expect(await listComments(db, { saveId })).toHaveLength(1);
    expect((await getList(db, shelf.id))?.title).toBe("A shelf");
    expect((await getCommunityThread(db, thread.id))?.title).toBe("A discussion");
    expect((await getCommunityThread(db, theirThread.id))?.replies).toHaveLength(1);
  });

  it("gives a reset profile its name and bio back, unless they wrote new ones", async () => {
    const mod = await admin();
    const reader = await insertUser(db);
    const reset = async (handle: string) => {
      const player = await insertUser(db, { handle, name: "Old name", bio: "Old bio" });
      await reportProfile(db, reader.id, player.id, { reason: "other" });
      const [report] = await listContentReports(db, mod.id);
      await moderateContentReport(db, mod.id, report?.id ?? "", "hide");
      return { id: player.id, noticeId: await newestNotice(player.id) };
    };
    const profile = async (handle: string) =>
      (await getPlayerRecord(db, mod.id, handle))?.player.name;

    const ana = await reset("ana");
    expect(await profile("ana")).toBe("ana");
    await appealDecision(db, ana.id, ana.noticeId, { appeal: "That's my real name." });
    expect((await listAppeals(db, mod.id))[0]?.text).toBe("Old name\nOld bio");
    await answerAppeal(db, mod.id, ana.noticeId, { decision: "undo" });
    expect(await profile("ana")).toBe("Old name");

    const ben = await reset("ben");
    await updateProfile(db, ben.id, { name: "New name", handle: "ben", bio: "" });
    await undoDecision(db, mod.id, ben.noticeId);
    expect(await profile("ben")).toBe("New name");
    const { profile: exported } = await exportAccountData(db, ben.id);
    expect(exported?.bio).toBe("Old bio");
  });

  it("lets moderators change their mind on their own, but not about themselves", async () => {
    const mod = await admin();
    const { writer, saveId, noticeId } = await hiddenReview(mod.id);
    await expect(undoDecision(db, writer.id, noticeId)).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(getPlayerRecord(db, writer.id, "writer")).rejects.toMatchObject({
      code: "forbidden",
    });
    expect(await getPlayerRecord(db, mod.id, "nobody")).toBeNull();
    // An appeal that was waiting is answered by it.
    await appealDecision(db, writer.id, noticeId, { appeal: "Please look at this again." });
    await undoDecision(db, mod.id, noticeId);
    await undoDecision(db, mod.id, noticeId);
    expect((await getSave(db, saveId))?.review?.body).toBe("Every run felt different.");
    expect(await listAppeals(db, mod.id)).toEqual([]);
    const record = await getPlayerRecord(db, mod.id, "writer");
    expect(record?.decisions).toMatchObject([{ state: "undone", moderator: "mod" }]);

    // One moderator can't overrule another about their own writing.
    const second = await admin("mod2");
    const own = await review(second.id, "By a moderator.");
    await reportReview(db, writer.id, own.id, { reason: "spam" });
    const [report] = await listContentReports(db, mod.id);
    await moderateContentReport(db, mod.id, report?.id ?? "", "hide");
    const about = await newestNotice(second.id);
    await expect(undoDecision(db, second.id, about)).rejects.toMatchObject({ code: "forbidden" });
    await appealDecision(db, second.id, about, { appeal: "Please look at this again." });
    expect(await listAppeals(db, second.id)).toEqual([]);
    expect(await listAppeals(db, mod.id)).toHaveLength(1);
  });

  it("has nothing left to decide once it's deleted or emptied", async () => {
    const mod = await admin();
    const { writer, saveId, noticeId } = await hiddenReview(mod.id);
    await appealDecision(db, writer.id, noticeId, { appeal: "Please look at this again." });
    // Emptied by its writer: taking the decision back mustn't show an empty review.
    await updateSave(db, writer.id, saveId, { review: null });
    expect(await getDecision(db, writer.id, noticeId)).toMatchObject({ canAppeal: false });
    await answerAppeal(db, mod.id, noticeId, { decision: "undo" });
    expect(await getSave(db, saveId)).toMatchObject({ review: null, reviewHidden: false });

    await resetDb(db);
    const mod2 = await admin();
    const gone = await hiddenReview(mod2.id);
    await deleteSave(db, gone.writer.id, gone.saveId);
    expect(await getDecision(db, gone.writer.id, gone.noticeId)).toMatchObject({
      canAppeal: false,
    });
    await expect(
      appealDecision(db, gone.writer.id, gone.noticeId, { appeal: "Please look at this again." }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(undoDecision(db, mod2.id, gone.noticeId)).rejects.toMatchObject({
      code: "invalid",
    });
  });
});
