import { notifications, reviewComments, users } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addComment,
  blockUser,
  COMMENTS_PER_HOUR,
  countUnread,
  createList,
  deleteComment,
  deleteList,
  editComment,
  exportAccountData,
  getCommentCounts,
  getDecision,
  inboxIds,
  listCommentReports,
  listComments,
  listContentReports,
  listInbox,
  listRecentShelves,
  listUserLists,
  logSave,
  markInboxRead,
  moderateCommentReport,
  moderateContentReport,
  reportComment,
  reportShelf,
  summarizeUnread,
  updateSave,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

async function reviewed(authorId: string) {
  const game = await insertGame(db, { title: "Hades" });
  return logSave(db, authorId, {
    gameId: game.id,
    rating: 9,
    review: { body: "Every run felt different.", hasSpoilers: false },
  });
}

const say = (body: string) => ({ body, hasSpoilers: false });

describe("comments on reviews", () => {
  it("lists comments oldest first and tells the review's author", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db, { name: "Ana" });
    const save = await reviewed(author.id);

    await addComment(db, ana.id, { saveId: save.id }, say("  Same here, the music too.  "));
    await addComment(
      db,
      ana.id,
      { saveId: save.id },
      { body: "And the ending!", hasSpoilers: true },
    );

    const comments = await listComments(db, { saveId: save.id });
    expect(comments.map((c) => [c.body, c.hasSpoilers, c.author.name])).toEqual([
      ["Same here, the music too.", false, "Ana"],
      ["And the ending!", true, "Ana"],
    ]);
    expect((await getCommentCounts(db, { saveIds: [save.id] })).get(save.id)).toBe(2);

    const inbox = await listInbox(db, author.id, { community: false });
    expect(inbox.map((item) => item.kind)).toEqual(["review_comment", "review_comment"]);
    expect(inbox[0]).toMatchObject({
      saveId: save.id,
      game: { title: "Hades" },
      actor: { name: "Ana" },
    });
    expect(await countUnread(db, author.id, { community: false })).toBe(2);
  });

  it("keeps a comment once when it's sent again, and tells nobody twice", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(author.id);
    const first = await addComment(db, ana.id, { saveId: save.id }, say("Same here!"));
    const second = await addComment(db, ana.id, { saveId: save.id }, say("Same here!"));
    expect(second.id).toBe(first.id);
    expect(await listComments(db, { saveId: save.id })).toHaveLength(1);
    expect(await countUnread(db, author.id, { community: false })).toBe(1);

    // Somebody else says the same, or she does under another review.
    const bob = await insertUser(db);
    await addComment(db, bob.id, { saveId: save.id }, say("Same here!"));
    expect(await listComments(db, { saveId: save.id })).toHaveLength(2);
    const other = await reviewed(author.id);
    await addComment(db, ana.id, { saveId: other.id }, say("Same here!"));
    expect(await listComments(db, { saveId: other.id })).toHaveLength(1);
  });

  it("tells earlier commenters when the review's author answers, once each", async () => {
    const author = await insertUser(db, { name: "Author" });
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const save = await reviewed(author.id);
    await addComment(db, ana.id, { saveId: save.id }, say("Did you try the spear?"));
    await addComment(db, ana.id, { saveId: save.id }, say("It's great."));
    await addComment(db, ben.id, { saveId: save.id }, say("Shield for me."));

    await addComment(db, author.id, { saveId: save.id }, say("Both, eventually!"));
    for (const user of [ana, ben]) {
      const inbox = await listInbox(db, user.id, { community: false });
      expect(inbox).toMatchObject([{ kind: "comment_reply", actor: { name: "Author" } }]);
    }
    // The author isn't told about their own comment.
    expect(
      (await listInbox(db, author.id, { community: false })).filter(
        (item) => "actor" in item && item.actor.name === "Author",
      ),
    ).toEqual([]);
  });

  it("keeps one unread answer per commenter, however many the author writes", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(author.id);
    await addComment(db, ana.id, { saveId: save.id }, say("Thoughts on the ending?"));
    for (const answer of ["Loved it.", "Also the music.", "And the final boss."])
      await addComment(db, author.id, { saveId: save.id }, say(answer));
    expect(await countUnread(db, ana.id, { community: false })).toBe(1);
    // Once read, the next answer notifies again.
    await markInboxRead(db, ana.id, inboxIds(await listInbox(db, ana.id, { community: false })));
    await addComment(db, author.id, { saveId: save.id }, say("One more thing."));
    expect(await countUnread(db, ana.id, { community: false })).toBe(1);
  });

  it("shows the newest comments when there are more than fit", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(author.id);
    for (const body of ["one", "two", "three"])
      await addComment(db, ana.id, { saveId: save.id }, say(body));
    expect((await listComments(db, { saveId: save.id }, { limit: 2 })).map((c) => c.body)).toEqual([
      "two",
      "three",
    ]);
  });

  it("lets only the writer edit, and the writer, the review's author or a moderator delete", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const admin = await insertUser(db);
    await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.id));
    const save = await reviewed(author.id);
    const comment = await addComment(db, ana.id, { saveId: save.id }, say("First!"));

    await expect(editComment(db, ben.id, comment.id, say("Mine now"))).rejects.toMatchObject({
      code: "forbidden",
    });
    await editComment(db, ana.id, comment.id, say("Loved this review."));
    expect((await listComments(db, { saveId: save.id }))[0]?.body).toBe("Loved this review.");

    await expect(deleteComment(db, ben.id, comment.id)).rejects.toMatchObject({
      code: "forbidden",
    });
    await deleteComment(db, author.id, comment.id);
    expect(await listComments(db, { saveId: save.id })).toEqual([]);
    // Its notification went with it, and deleting again is harmless.
    expect(await countUnread(db, author.id, { community: false })).toBe(0);
    await deleteComment(db, author.id, comment.id);

    const second = await addComment(db, ana.id, { saveId: save.id }, say("Again"));
    await deleteComment(db, admin.id, second.id);
    const third = await addComment(db, ana.id, { saveId: save.id }, say("Third"));
    await deleteComment(db, ana.id, third.id);
    expect(await listComments(db, { saveId: save.id })).toEqual([]);
  });

  it("refuses empty comments, comments on saves without a review, and too many an hour", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(author.id);
    await expect(addComment(db, ana.id, { saveId: save.id }, say("   "))).rejects.toMatchObject({
      code: "invalid",
    });
    const game = await insertGame(db);
    const bare = await logSave(db, author.id, { gameId: game.id, rating: 6 });
    await expect(addComment(db, ana.id, { saveId: bare.id }, say("Hi"))).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(addComment(db, ana.id, { saveId: "not-an-id" }, say("Hi"))).rejects.toMatchObject({
      code: "not_found",
    });

    await db.insert(reviewComments).values(
      Array.from({ length: COMMENTS_PER_HOUR }, (_, i) => ({
        saveId: save.id,
        authorId: ana.id,
        body: `Comment ${i}`,
      })),
    );
    await expect(
      addComment(db, ana.id, { saveId: save.id }, say("One more")),
    ).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("goes with the review when it's removed", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(author.id);
    await addComment(db, ana.id, { saveId: save.id }, say("Nice."));
    await updateSave(db, author.id, save.id, { review: null });
    expect(await db.select().from(reviewComments)).toEqual([]);
    expect(await db.select().from(notifications)).toEqual([]);
  });

  it("is reported once per person, and moderators hide it, notifications included", async () => {
    const author = await insertUser(db);
    const spammer = await insertUser(db);
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const admin = await insertUser(db);
    await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.id));
    const save = await reviewed(author.id);
    const spam = await addComment(
      db,
      spammer.id,
      { saveId: save.id },
      say("Cheap gold at a site you know."),
    );

    await expect(reportComment(db, spammer.id, spam.id, { reason: "spam" })).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(reportComment(db, ana.id, spam.id, { reason: "nonsense" })).rejects.toMatchObject({
      code: "invalid",
    });
    await reportComment(db, ana.id, spam.id, { reason: "spam" });
    await reportComment(db, ana.id, spam.id, { reason: "spam" }); // once is enough
    await reportComment(db, ben.id, spam.id, { reason: "harassment" });

    await expect(listCommentReports(db, ana.id)).rejects.toMatchObject({ code: "forbidden" });
    const reports = await listCommentReports(db, admin.id);
    expect(reports).toHaveLength(2);
    expect(reports[0]).toMatchObject({ reason: "spam", game: "Hades", saveId: save.id });
    // Moderators see what was reported even if it's edited afterwards.
    await editComment(db, spammer.id, spam.id, say("Nothing to see here."));
    expect((await listCommentReports(db, admin.id))[0]).toMatchObject({
      body: "Nothing to see here.",
      reportedBody: "Cheap gold at a site you know.",
    });

    await moderateCommentReport(db, admin.id, reports[0]!.id, "hide");
    // Hiding closes every report on it, and the comment leaves the page and the inbox.
    expect(await listCommentReports(db, admin.id)).toEqual([]);
    expect(await listComments(db, { saveId: save.id })).toEqual([]);
    expect(await getCommentCounts(db, { saveIds: [save.id] })).toEqual(new Map());
    expect(await listInbox(db, author.id, { community: false })).toEqual([]);
    expect(await countUnread(db, author.id, { community: false })).toBe(0);
    await expect(editComment(db, spammer.id, spam.id, say("Edited"))).rejects.toMatchObject({
      code: "not_found",
    });

    const fine = await addComment(
      db,
      spammer.id,
      { saveId: save.id },
      say("Sorry, a real comment."),
    );
    await reportComment(db, ana.id, fine.id, { reason: "other" });
    const [open] = await listCommentReports(db, admin.id);
    await moderateCommentReport(db, admin.id, open!.id, "dismiss");
    expect((await listComments(db, { saveId: save.id })).map((c) => c.body)).toEqual([
      "Sorry, a real comment.",
    ]);
  });

  it("goes in the writer's data export", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(author.id);
    await addComment(db, ana.id, { saveId: save.id }, say("Lovely."));
    const data = await exportAccountData(db, ana.id);
    expect(data.comments).toMatchObject([
      { review: save.id, game: { title: "Hades" }, body: "Lovely.", hiddenByModerators: false },
    ]);
    const authorData = await exportAccountData(db, author.id);
    expect(authorData.notifications).toMatchObject([{ kind: "review_comment", review: save.id }]);
  });
});

describe("comments on shelves", () => {
  const shelfOf = async (ownerId: string, title = "Best roguelikes") => {
    const list = await createList(db, ownerId, { title });
    return { id: list.id, subject: { listId: list.id } };
  };

  it("tells the shelf's owner, and earlier commenters when the owner answers", async () => {
    const owner = await insertUser(db, { name: "Owner", handle: "owner" });
    const ana = await insertUser(db, { name: "Ana" });
    const ben = await insertUser(db, { name: "Ben" });
    const shelf = await shelfOf(owner.id);

    await addComment(db, ana.id, shelf.subject, say("  Where's Dead Cells?  "));
    await addComment(db, ben.id, shelf.subject, { body: "Loved that twist.", hasSpoilers: true });
    expect(
      (await listComments(db, shelf.subject)).map((c) => [c.body, c.hasSpoilers, c.author.name]),
    ).toEqual([
      ["Where's Dead Cells?", false, "Ana"],
      ["Loved that twist.", true, "Ben"],
    ]);
    const counts = await getCommentCounts(db, { listIds: [shelf.id] });
    expect(counts).toEqual(new Map([[shelf.id, 2]]));

    const inbox = await listInbox(db, owner.id, { community: false });
    expect(inbox).toMatchObject([
      { kind: "shelf_comment", actor: { name: "Ben" } },
      { kind: "shelf_comment", actor: { name: "Ana" } },
    ]);
    expect(inbox[0]).toMatchObject({
      shelf: { id: shelf.id, title: "Best roguelikes", owner: "owner" },
    });
    expect(await countUnread(db, owner.id, { community: false })).toBe(2);

    // Two answers, but one unread notification each.
    await addComment(db, owner.id, shelf.subject, say("Next on the list!"));
    await addComment(db, owner.id, shelf.subject, say("Promise."));
    for (const user of [ana, ben]) {
      expect(await listInbox(db, user.id, { community: false })).toMatchObject([
        { kind: "shelf_comment_reply", actor: { name: "Owner" }, shelf: { id: shelf.id } },
      ]);
    }
    const week = { since: new Date(Date.now() - 60_000), community: false };
    expect(await summarizeUnread(db, ana.id, week)).toMatchObject({ comments: 1 });
  });

  it("keeps the comments of a shelf and of a review apart", async () => {
    const owner = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(owner.id);
    const shelf = await shelfOf(owner.id);
    await addComment(db, ana.id, { saveId: save.id }, say("On the review"));
    await addComment(db, ana.id, shelf.subject, say("On the shelf"));
    expect((await listComments(db, { saveId: save.id })).map((c) => c.body)).toEqual([
      "On the review",
    ]);
    expect((await listComments(db, shelf.subject)).map((c) => c.body)).toEqual(["On the shelf"]);
    // An answer under the shelf doesn't count as one under the review, and the other way round.
    await addComment(db, owner.id, { saveId: save.id }, say("Thanks!"));
    await addComment(db, owner.id, shelf.subject, say("Thanks!"));
    const kinds = (await listInbox(db, ana.id, { community: false })).map((item) => item.kind);
    expect(kinds).toEqual(["shelf_comment_reply", "comment_reply"]);
  });

  it("lets the writer edit, and the writer, the shelf's owner or a moderator delete", async () => {
    const owner = await insertUser(db);
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const admin = await insertUser(db);
    await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.id));
    const shelf = await shelfOf(owner.id);
    const comment = await addComment(db, ana.id, shelf.subject, say("First!"));

    await editComment(db, ana.id, comment.id, say("Nice shelf."));
    await expect(editComment(db, owner.id, comment.id, say("Mine"))).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(deleteComment(db, ben.id, comment.id)).rejects.toMatchObject({
      code: "forbidden",
    });
    expect((await listComments(db, shelf.subject)).map((c) => c.body)).toEqual(["Nice shelf."]);
    await deleteComment(db, owner.id, comment.id);
    const second = await addComment(db, ana.id, shelf.subject, say("Again"));
    await deleteComment(db, admin.id, second.id);
    const third = await addComment(db, ana.id, shelf.subject, say("Third"));
    await deleteComment(db, ana.id, third.id);
    expect(await listComments(db, shelf.subject)).toEqual([]);
    expect(await countUnread(db, owner.id, { community: false })).toBe(0);
  });

  it("shares the hourly limit with comments on reviews, and needs a shelf that exists", async () => {
    const owner = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(owner.id);
    const shelf = await shelfOf(owner.id);
    for (const listId of ["not-an-id", "00000000-0000-4000-8000-000000000000"])
      await expect(addComment(db, ana.id, { listId }, say("Hi"))).rejects.toMatchObject({
        code: "not_found",
      });
    expect(await listComments(db, { listId: "not-an-id" })).toEqual([]);

    await db.insert(reviewComments).values(
      Array.from({ length: COMMENTS_PER_HOUR }, (_, i) => ({
        ...(i % 2 ? { saveId: save.id } : { listId: shelf.id }),
        authorId: ana.id,
        body: `Comment ${i}`,
      })),
    );
    await expect(addComment(db, ana.id, shelf.subject, say("One more"))).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("isn't possible between players who blocked each other, who don't see each other's", async () => {
    const owner = await insertUser(db);
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const shelf = await shelfOf(owner.id);
    await addComment(db, ana.id, shelf.subject, say("From Ana"));
    await addComment(db, ben.id, shelf.subject, say("From Ben"));
    await blockUser(db, owner.id, ana.id);
    await expect(addComment(db, ana.id, shelf.subject, say("Hello?"))).rejects.toMatchObject({
      code: "forbidden",
    });
    const seenBy = async (viewerId: string | null) =>
      (await listComments(db, shelf.subject, { viewerId })).map((c) => c.body);
    expect(await seenBy(owner.id)).toEqual(["From Ben"]);
    expect(await seenBy(ana.id)).toEqual(["From Ana", "From Ben"]);
    expect(await seenBy(null)).toEqual(["From Ana", "From Ben"]);
    // Someone blocked doesn't hear about the owner's answers.
    await addComment(db, owner.id, shelf.subject, say("Thanks, both"));
    expect(await countUnread(db, ana.id, { community: false })).toBe(0);
    expect(await countUnread(db, ben.id, { community: false })).toBe(1);
  });

  it("is reported and hidden like any other, and its writer is told where it was", async () => {
    const owner = await insertUser(db, { handle: "owner" });
    const spammer = await insertUser(db);
    const ana = await insertUser(db, { handle: "ana" });
    const admin = await insertUser(db);
    await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.id));
    const shelf = await shelfOf(owner.id);
    const spam = await addComment(db, spammer.id, shelf.subject, say("Cheap gold here."));
    await reportComment(db, ana.id, spam.id, { reason: "spam" });
    const reports = await listCommentReports(db, admin.id);
    expect(reports).toMatchObject([
      {
        reporterHandle: "ana",
        saveId: null,
        game: null,
        listId: shelf.id,
        shelf: "Best roguelikes",
        shelfOwner: "owner",
      },
    ]);
    await moderateCommentReport(db, admin.id, reports[0]!.id, "hide");
    expect(await listComments(db, shelf.subject)).toEqual([]);
    expect(await getCommentCounts(db, { listIds: [shelf.id] })).toEqual(new Map());
    expect(await countUnread(db, owner.id, { community: false })).toBe(0);
    const inbox = await listInbox(db, spammer.id, { community: false });
    expect(inbox).toMatchObject([
      { kind: "moderation", subject: "shelf_comment", reason: "spam", title: "Best roguelikes" },
    ]);
    expect(await getDecision(db, spammer.id, inbox[0]!.id)).toMatchObject({
      path: `/u/owner/shelves/${shelf.id}#comments`,
    });
  });

  it("is counted on the shelf's card, hidden ones aside", async () => {
    const owner = await insertUser(db);
    const ana = await insertUser(db);
    const admin = await insertUser(db);
    await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.id));
    const game = await insertGame(db);
    const { id: listId } = await createList(db, owner.id, { title: "Cosy" }, game.id);
    await createList(db, owner.id, { title: "Quiet" });
    await addComment(db, ana.id, { listId }, say("So cosy."));
    const rude = await addComment(db, ana.id, { listId }, say("Something rude"));
    const cards = async () =>
      (await listUserLists(db, owner.id)).map((list) => [list.title, list.comments]);
    expect(await cards()).toEqual([
      ["Quiet", 0],
      ["Cosy", 2],
    ]);
    await reportComment(db, owner.id, rude.id, { reason: "harassment" });
    const [report] = await listCommentReports(db, admin.id);
    await moderateCommentReport(db, admin.id, report!.id, "hide");
    expect(await cards()).toContainEqual(["Cosy", 1]);
    expect(await listRecentShelves(db)).toMatchObject([{ title: "Cosy", comments: 1 }]);
  });

  it("closes with a shelf moderators hid, and goes with one that's deleted", async () => {
    const owner = await insertUser(db);
    const ana = await insertUser(db);
    const admin = await insertUser(db);
    await db.update(users).set({ role: "admin" }).where(eq(users.id, admin.id));
    const rude = await shelfOf(owner.id, "Something rude");
    await addComment(db, ana.id, rude.subject, say("Really?"));
    await reportShelf(db, ana.id, rude.id, { reason: "harassment" });
    const [report] = await listContentReports(db, admin.id);
    await moderateContentReport(db, admin.id, report!.id, "hide");
    await expect(addComment(db, ana.id, rude.subject, say("Told you"))).rejects.toMatchObject({
      code: "not_found",
    });
    // Its comment no longer notifies; what's left is the moderators' notice.
    const kinds = (await listInbox(db, owner.id, { community: false })).map((item) => item.kind);
    expect(kinds).toEqual(["moderation"]);

    const fine = await shelfOf(owner.id);
    await addComment(db, ana.id, fine.subject, say("Better."));
    await deleteList(db, owner.id, fine.id);
    await deleteList(db, owner.id, rude.id);
    expect(await db.select().from(reviewComments)).toEqual([]);
    expect(await db.select().from(notifications)).toEqual([]);
  });

  it("belongs to exactly one review or shelf, whatever writes it", async () => {
    const owner = await insertUser(db);
    const save = await reviewed(owner.id);
    const shelf = await shelfOf(owner.id);
    const body = { authorId: owner.id, body: "Hi" };
    await expect(db.insert(reviewComments).values(body)).rejects.toThrow();
    await expect(
      db.insert(reviewComments).values({ ...body, saveId: save.id, listId: shelf.id }),
    ).rejects.toThrow();
  });

  it("goes in the writer's data export, next to those on reviews", async () => {
    const owner = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(owner.id);
    const shelf = await shelfOf(owner.id);
    await addComment(db, ana.id, { saveId: save.id }, say("Lovely."));
    await addComment(db, ana.id, shelf.subject, say("Great shelf."));
    const data = await exportAccountData(db, ana.id);
    expect(data.comments).toMatchObject([
      { review: save.id, shelf: null, game: { title: "Hades" }, body: "Lovely." },
      {
        review: null,
        shelf: { id: shelf.id, title: "Best roguelikes" },
        game: null,
        body: "Great shelf.",
      },
    ]);
    const ownerData = await exportAccountData(db, owner.id);
    expect(ownerData.notifications).toMatchObject([
      { kind: "review_comment", review: save.id, shelf: null },
      { kind: "shelf_comment", review: null, shelf: shelf.id },
    ]);
  });
});
