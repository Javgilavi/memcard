import { notifications } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  countUnread,
  createCommunityReply,
  createCommunityThread,
  deleteSave,
  follow,
  getReviewLikes,
  likeReview,
  listInbox,
  logSave,
  markInboxRead,
  notify,
  unfollow,
  unlikeReview,
  updateSave,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

async function reviewed(authorId: string, title = "Hades") {
  const game = await insertGame(db, { title });
  return logSave(db, authorId, {
    gameId: game.id,
    rating: 8,
    review: { body: "Every run felt different.", hasSpoilers: false },
  });
}

describe("likes on reviews", () => {
  it("counts likes, knows the viewer's, and tells the author once", async () => {
    const author = await insertUser(db);
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const save = await reviewed(author.id);

    await likeReview(db, ana.id, save.id);
    await likeReview(db, ana.id, save.id); // a second like changes nothing
    await likeReview(db, ben.id, save.id);

    const likes = await getReviewLikes(db, [save.id], ana.id);
    expect(likes.get(save.id)).toEqual({ count: 2, liked: true });
    expect((await getReviewLikes(db, [save.id])).get(save.id)).toEqual({ count: 2, liked: false });

    const inbox = await listInbox(db, author.id, { community: false });
    expect(inbox).toHaveLength(2);
    expect(inbox[0]).toMatchObject({ kind: "review_like", saveId: save.id, read: false });
    expect(inbox[0]?.kind === "review_like" && inbox[0].game.title).toBe("Hades");
    expect(await countUnread(db, author.id, { community: false })).toBe(2);
  });

  it("refuses likes on your own review or on a save without one", async () => {
    const author = await insertUser(db);
    const save = await reviewed(author.id);
    await expect(likeReview(db, author.id, save.id)).rejects.toMatchObject({ code: "invalid" });
    const game = await insertGame(db);
    const bare = await logSave(db, author.id, { gameId: game.id, rating: 6 });
    const other = await insertUser(db);
    await expect(likeReview(db, other.id, bare.id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("takes an unread notification back on unlike, but never re-sends a read one", async () => {
    const author = await insertUser(db);
    const fan = await insertUser(db);
    const save = await reviewed(author.id);

    await likeReview(db, fan.id, save.id);
    await unlikeReview(db, fan.id, save.id);
    expect(await getReviewLikes(db, [save.id], fan.id)).toEqual(new Map());
    expect(await countUnread(db, author.id, { community: false })).toBe(0);

    await likeReview(db, fan.id, save.id);
    await markInboxRead(db, author.id, { community: false, upTo: new Date() });
    await unlikeReview(db, fan.id, save.id);
    await likeReview(db, fan.id, save.id);
    // Liking on and off can't flood the author's inbox.
    expect(await countUnread(db, author.id, { community: false })).toBe(0);
    expect(await listInbox(db, author.id, { community: false })).toHaveLength(1);
    await unlikeReview(db, fan.id, save.id); // and unliking twice is harmless
    await unlikeReview(db, fan.id, save.id);
  });

  it("drops likes with the review, and notifications with the save", async () => {
    const author = await insertUser(db);
    const fan = await insertUser(db);
    const save = await reviewed(author.id);
    await likeReview(db, fan.id, save.id);

    await updateSave(db, author.id, save.id, { review: null });
    expect(await getReviewLikes(db, [save.id])).toEqual(new Map());

    await deleteSave(db, author.id, save.id);
    expect(await db.select().from(notifications)).toEqual([]);
  });
});

describe("the inbox", () => {
  it("tells you about new followers, once, and forgets an unfollow", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db, { name: "Ben" });
    await follow(db, ben.id, ana.id);
    await follow(db, ben.id, ana.id);
    expect(await listInbox(db, ana.id, { community: false })).toMatchObject([
      { kind: "follow", actor: { name: "Ben" } },
    ]);
    await unfollow(db, ben.id, ana.id);
    expect(await listInbox(db, ana.id, { community: false })).toEqual([]);
  });

  it("merges community replies in, newest first, and hides spoiler titles", async () => {
    const owner = await insertUser(db);
    const helper = await insertUser(db);
    const game = await insertGame(db);
    const thread = await createCommunityThread(db, owner.id, {
      gameId: game.id,
      kind: "question",
      topic: "tips",
      title: "Where is the hidden passage?",
      body: "I searched the northern wall but still cannot find the entrance.",
      hasSpoilers: true,
    });
    await follow(db, helper.id, owner.id);
    await createCommunityReply(db, helper.id, thread.id, {
      body: "Try the wall behind the waterfall.",
      hasSpoilers: false,
    });

    const inbox = await listInbox(db, owner.id, { community: true });
    expect(inbox.map((item) => item.kind)).toEqual(["community_reply", "follow"]);
    expect(inbox[0]).toMatchObject({ threadId: thread.id, threadTitle: null });
    expect(await countUnread(db, owner.id, { community: true })).toBe(2);
    // Without the community, only memcard's own notifications.
    expect(await countUnread(db, owner.id, { community: false })).toBe(1);

    await markInboxRead(db, owner.id, { community: true, upTo: new Date() });
    expect(await countUnread(db, owner.id, { community: true })).toBe(0);
    expect((await listInbox(db, owner.id, { community: true })).every((n) => n.read)).toBe(true);
  });

  it("leaves notifications newer than what was seen unread", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const seen = new Date(Date.now() - 60_000);
    await follow(db, ben.id, ana.id);
    await markInboxRead(db, ana.id, { community: false, upTo: seen });
    expect(await countUnread(db, ana.id, { community: false })).toBe(1);
  });

  it("never notifies you about yourself", async () => {
    const ana = await insertUser(db);
    await notify(db, { userId: ana.id, actorId: ana.id, kind: "follow" });
    expect(await countUnread(db, ana.id, { community: false })).toBe(0);
  });
});
