import { notifications, reviewComments, users } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addComment,
  COMMENTS_PER_HOUR,
  countUnread,
  deleteComment,
  editComment,
  exportAccountData,
  getCommentCounts,
  inboxIds,
  listCommentReports,
  listComments,
  listInbox,
  logSave,
  markInboxRead,
  moderateCommentReport,
  reportComment,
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

    await addComment(db, ana.id, save.id, say("  Same here, the music too.  "));
    await addComment(db, ana.id, save.id, { body: "And the ending!", hasSpoilers: true });

    const comments = await listComments(db, save.id);
    expect(comments.map((c) => [c.body, c.hasSpoilers, c.author.name])).toEqual([
      ["Same here, the music too.", false, "Ana"],
      ["And the ending!", true, "Ana"],
    ]);
    expect((await getCommentCounts(db, [save.id])).get(save.id)).toBe(2);

    const inbox = await listInbox(db, author.id, { community: false });
    expect(inbox.map((item) => item.kind)).toEqual(["review_comment", "review_comment"]);
    expect(inbox[0]).toMatchObject({
      saveId: save.id,
      game: { title: "Hades" },
      actor: { name: "Ana" },
    });
    expect(await countUnread(db, author.id, { community: false })).toBe(2);
  });

  it("tells earlier commenters when the review's author answers, once each", async () => {
    const author = await insertUser(db, { name: "Author" });
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const save = await reviewed(author.id);
    await addComment(db, ana.id, save.id, say("Did you try the spear?"));
    await addComment(db, ana.id, save.id, say("It's great."));
    await addComment(db, ben.id, save.id, say("Shield for me."));

    await addComment(db, author.id, save.id, say("Both, eventually!"));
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
    await addComment(db, ana.id, save.id, say("Thoughts on the ending?"));
    for (const answer of ["Loved it.", "Also the music.", "And the final boss."])
      await addComment(db, author.id, save.id, say(answer));
    expect(await countUnread(db, ana.id, { community: false })).toBe(1);
    // Once read, the next answer notifies again.
    await markInboxRead(db, ana.id, inboxIds(await listInbox(db, ana.id, { community: false })));
    await addComment(db, author.id, save.id, say("One more thing."));
    expect(await countUnread(db, ana.id, { community: false })).toBe(1);
  });

  it("shows the newest comments when there are more than fit", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(author.id);
    for (const body of ["one", "two", "three"]) await addComment(db, ana.id, save.id, say(body));
    expect((await listComments(db, save.id, { limit: 2 })).map((c) => c.body)).toEqual([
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
    const comment = await addComment(db, ana.id, save.id, say("First!"));

    await expect(editComment(db, ben.id, comment.id, say("Mine now"))).rejects.toMatchObject({
      code: "forbidden",
    });
    await editComment(db, ana.id, comment.id, say("Loved this review."));
    expect((await listComments(db, save.id))[0]?.body).toBe("Loved this review.");

    await expect(deleteComment(db, ben.id, comment.id)).rejects.toMatchObject({
      code: "forbidden",
    });
    await deleteComment(db, author.id, comment.id);
    expect(await listComments(db, save.id)).toEqual([]);
    // Its notification went with it, and deleting again is harmless.
    expect(await countUnread(db, author.id, { community: false })).toBe(0);
    await deleteComment(db, author.id, comment.id);

    const second = await addComment(db, ana.id, save.id, say("Again"));
    await deleteComment(db, admin.id, second.id);
    const third = await addComment(db, ana.id, save.id, say("Third"));
    await deleteComment(db, ana.id, third.id);
    expect(await listComments(db, save.id)).toEqual([]);
  });

  it("refuses empty comments, comments on saves without a review, and too many an hour", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(author.id);
    await expect(addComment(db, ana.id, save.id, say("   "))).rejects.toMatchObject({
      code: "invalid",
    });
    const game = await insertGame(db);
    const bare = await logSave(db, author.id, { gameId: game.id, rating: 6 });
    await expect(addComment(db, ana.id, bare.id, say("Hi"))).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(addComment(db, ana.id, "not-an-id", say("Hi"))).rejects.toMatchObject({
      code: "not_found",
    });

    await db.insert(reviewComments).values(
      Array.from({ length: COMMENTS_PER_HOUR }, (_, i) => ({
        saveId: save.id,
        authorId: ana.id,
        body: `Comment ${i}`,
      })),
    );
    await expect(addComment(db, ana.id, save.id, say("One more"))).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("goes with the review when it's removed", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(author.id);
    await addComment(db, ana.id, save.id, say("Nice."));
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
    const spam = await addComment(db, spammer.id, save.id, say("Cheap gold at a site you know."));

    await expect(reportComment(db, spammer.id, spam.id, "spam")).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(reportComment(db, ana.id, spam.id, "nonsense")).rejects.toMatchObject({
      code: "invalid",
    });
    await reportComment(db, ana.id, spam.id, "spam");
    await reportComment(db, ana.id, spam.id, "spam"); // once is enough
    await reportComment(db, ben.id, spam.id, "harassment");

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
    expect(await listComments(db, save.id)).toEqual([]);
    expect(await getCommentCounts(db, [save.id])).toEqual(new Map());
    expect(await listInbox(db, author.id, { community: false })).toEqual([]);
    expect(await countUnread(db, author.id, { community: false })).toBe(0);
    await expect(editComment(db, spammer.id, spam.id, say("Edited"))).rejects.toMatchObject({
      code: "not_found",
    });

    const fine = await addComment(db, spammer.id, save.id, say("Sorry, a real comment."));
    await reportComment(db, ana.id, fine.id, "other");
    const [open] = await listCommentReports(db, admin.id);
    await moderateCommentReport(db, admin.id, open!.id, "dismiss");
    expect((await listComments(db, save.id)).map((c) => c.body)).toEqual([
      "Sorry, a real comment.",
    ]);
  });

  it("goes in the writer's data export", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const save = await reviewed(author.id);
    await addComment(db, ana.id, save.id, say("Lovely."));
    const data = await exportAccountData(db, ana.id);
    expect(data.comments).toMatchObject([
      { review: save.id, game: { title: "Hades" }, body: "Lovely.", hiddenByModerators: false },
    ]);
    const authorData = await exportAccountData(db, author.id);
    expect(authorData.notifications).toMatchObject([{ kind: "review_comment", review: save.id }]);
  });
});
