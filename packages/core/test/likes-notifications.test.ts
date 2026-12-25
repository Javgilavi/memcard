import { communityReplies, notifications } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  blockUser,
  countUnread,
  createCommunityReply,
  createCommunityThread,
  createList,
  deleteList,
  deleteSave,
  exportAccountData,
  follow,
  getListLikes,
  getReviewLikes,
  inboxIds,
  likeList,
  likeReview,
  listCommunityNotifications,
  listInbox,
  listUserLists,
  logSave,
  markInboxRead,
  markNotificationRead,
  notify,
  summarizeUnread,
  unfollow,
  unlikeList,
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
    await markInboxRead(
      db,
      author.id,
      inboxIds(await listInbox(db, author.id, { community: false })),
    );
    await unlikeReview(db, fan.id, save.id);
    await likeReview(db, fan.id, save.id);
    // Liking on and off can't flood the author's inbox.
    expect(await countUnread(db, author.id, { community: false })).toBe(0);
    expect(await listInbox(db, author.id, { community: false })).toHaveLength(1);
    await unlikeReview(db, fan.id, save.id); // and unliking twice is harmless
    await unlikeReview(db, fan.id, save.id);
  });

  it("drops likes and their notifications with the review", async () => {
    const author = await insertUser(db);
    const fan = await insertUser(db);
    const save = await reviewed(author.id);
    await likeReview(db, fan.id, save.id);

    await updateSave(db, author.id, save.id, { review: null });
    // The like and its notification went with the review; unliking now is harmless.
    expect(await getReviewLikes(db, [save.id])).toEqual(new Map());
    expect(await db.select().from(notifications)).toEqual([]);
    await unlikeReview(db, fan.id, save.id);
    await expect(likeReview(db, fan.id, save.id)).rejects.toMatchObject({ code: "not_found" });

    await deleteSave(db, author.id, save.id);
  });
});

describe("likes on shelves", () => {
  it("counts likes, knows the viewer's, and tells the owner once per shelf", async () => {
    const owner = await insertUser(db, { handle: "owner" });
    const ana = await insertUser(db, { name: "Ana" });
    const ben = await insertUser(db);
    const cosy = await createList(db, owner.id, { title: "Cosy" });
    const scary = await createList(db, owner.id, { title: "Scary" });

    await likeList(db, ana.id, cosy.id);
    await likeList(db, ana.id, cosy.id); // a second like changes nothing
    await likeList(db, ben.id, cosy.id);
    await likeList(db, ana.id, scary.id); // the same person, another shelf

    expect(await getListLikes(db, cosy.id, ana.id)).toEqual({ count: 2, liked: true });
    expect(await getListLikes(db, cosy.id, owner.id)).toEqual({ count: 2, liked: false });
    expect(await getListLikes(db, cosy.id)).toEqual({ count: 2, liked: false });
    const cards = (await listUserLists(db, owner.id)).map((list) => [list.title, list.likes]);
    expect(new Map(cards as [string, number][])).toEqual(
      new Map([
        ["Cosy", 2],
        ["Scary", 1],
      ]),
    );

    const inbox = await listInbox(db, owner.id, { community: false });
    expect(inbox).toHaveLength(3);
    expect(inbox[0]).toMatchObject({
      kind: "shelf_like",
      actor: { name: "Ana" },
      shelf: { id: scary.id, title: "Scary", owner: "owner" },
    });
    const week = { since: new Date(Date.now() - 60_000), community: false };
    expect(await summarizeUnread(db, owner.id, week)).toMatchObject({ likes: 3, comments: 0 });
    expect((await exportAccountData(db, ana.id)).likedShelves).toMatchObject([
      { shelf: { id: cosy.id, title: "Cosy" }, owner: "owner" },
      { shelf: { id: scary.id, title: "Scary" }, owner: "owner" },
    ]);
  });

  it("takes back only that shelf's unread notification on unlike", async () => {
    const owner = await insertUser(db);
    const fan = await insertUser(db);
    const cosy = await createList(db, owner.id, { title: "Cosy" });
    const scary = await createList(db, owner.id, { title: "Scary" });
    for (const list of [cosy, scary]) await likeList(db, fan.id, list.id);
    await unlikeList(db, fan.id, cosy.id);
    await unlikeList(db, fan.id, cosy.id); // twice is harmless
    expect(await getListLikes(db, cosy.id, fan.id)).toEqual({ count: 0, liked: false });
    expect(await listInbox(db, owner.id, { community: false })).toMatchObject([
      { kind: "shelf_like", shelf: { title: "Scary" } },
    ]);
  });

  it("refuses your own shelf, one that's gone and one of a player who blocked you", async () => {
    const owner = await insertUser(db);
    const fan = await insertUser(db);
    const list = await createList(db, owner.id, { title: "Cosy" });
    await expect(likeList(db, owner.id, list.id)).rejects.toMatchObject({ code: "invalid" });
    await expect(likeList(db, fan.id, "not-an-id")).rejects.toMatchObject({ code: "not_found" });
    await blockUser(db, owner.id, fan.id);
    await expect(likeList(db, fan.id, list.id)).rejects.toMatchObject({ code: "forbidden" });
    await deleteList(db, owner.id, list.id);
    await expect(likeList(db, fan.id, list.id)).rejects.toMatchObject({ code: "not_found" });
    await unlikeList(db, fan.id, list.id); // nothing left to take back
  });

  it("goes with the shelf, notification included", async () => {
    const owner = await insertUser(db);
    const fan = await insertUser(db);
    const list = await createList(db, owner.id, { title: "Cosy" });
    await likeList(db, fan.id, list.id);
    await deleteList(db, owner.id, list.id);
    expect(await getListLikes(db, list.id, fan.id)).toEqual({ count: 0, liked: false });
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

    await markInboxRead(db, owner.id, inboxIds(await listInbox(db, owner.id, { community: true })));
    expect(await countUnread(db, owner.id, { community: true })).toBe(0);
    expect((await listInbox(db, owner.id, { community: true })).every((n) => n.read)).toBe(true);
  });

  it("marks exactly what was shown as read, and nothing else", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const cy = await insertUser(db);
    await follow(db, ben.id, ana.id);
    // The page shows this list; times come back at millisecond precision, the database
    // keeps microseconds, so marking by time would miss the newest one.
    const shown = await listInbox(db, ana.id, { community: false });
    await follow(db, cy.id, ana.id); // arrives while the page is open
    await markInboxRead(db, ana.id, inboxIds(shown));
    expect(await countUnread(db, ana.id, { community: false })).toBe(1);
    expect((await listInbox(db, ana.id, { community: false }))[0]).toMatchObject({
      kind: "follow",
      read: false,
    });
    // Someone else's ids do nothing.
    await markInboxRead(db, cy.id, inboxIds(await listInbox(db, ana.id, { community: false })));
    expect(await countUnread(db, ana.id, { community: false })).toBe(1);
  });

  it("marks one as read, of any kind, and only its player's", async () => {
    const [ana, ben, cy] = [await insertUser(db), await insertUser(db), await insertUser(db)];
    await follow(db, ben.id, ana.id);
    await follow(db, cy.id, ana.id);
    const game = await insertGame(db);
    const thread = await createCommunityThread(db, ana.id, {
      gameId: game.id,
      kind: "question",
      topic: "general",
      title: "Is it worth it?",
      body: "I liked the first one.",
      hasSpoilers: false,
    });
    await createCommunityReply(db, ben.id, thread.id, { body: "It is.", hasSpoilers: false });
    const unread = async () =>
      (await listInbox(db, ana.id, { community: true })).filter((item) => !item.read);
    const [reply, latest] = await unread();
    expect(reply?.kind).toBe("community_reply");

    await markNotificationRead(db, cy.id, reply!.id);
    expect(await unread()).toHaveLength(3);
    await markNotificationRead(db, ana.id, reply!.id);
    await markNotificationRead(db, ana.id, latest!.id);
    expect(await unread()).toMatchObject([{ kind: "follow", actor: { handle: ben.handle } }]);
  });

  it("clears unread notifications past the end of the list too", async () => {
    const star = await insertUser(db);
    const fans = await Promise.all(Array.from({ length: 45 }, () => insertUser(db)));
    for (const fan of fans) await follow(db, fan.id, star.id);
    const shown = await listInbox(db, star.id, { community: false });
    expect(shown).toHaveLength(40);
    await markInboxRead(db, star.id, inboxIds(shown));
    expect(await countUnread(db, star.id, { community: false })).toBe(0);
  });

  it("leaves out community replies that moderators hid", async () => {
    const owner = await insertUser(db);
    const helper = await insertUser(db);
    const game = await insertGame(db);
    const thread = await createCommunityThread(db, owner.id, {
      gameId: game.id,
      kind: "question",
      topic: "tips",
      title: "Where is the hidden passage?",
      body: "I searched the northern wall but still cannot find the entrance.",
      hasSpoilers: false,
    });
    const reply = await createCommunityReply(db, helper.id, thread.id, {
      body: "Buy my gold at a site you can guess.",
      hasSpoilers: false,
    });
    await db
      .update(communityReplies)
      .set({ isHidden: true })
      .where(eq(communityReplies.id, reply.id));
    expect(await listInbox(db, owner.id, { community: true })).toEqual([]);
    expect(await countUnread(db, owner.id, { community: true })).toBe(0);
    // The community page's own badge agrees.
    expect(await listCommunityNotifications(db, owner.id)).toEqual([]);
  });

  it("can follow without notifying, where notifications are off", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    await follow(db, ben.id, ana.id, { notify: false });
    await unfollow(db, ben.id, ana.id, { notify: false });
    await follow(db, ben.id, ana.id, { notify: false });
    expect(await db.select().from(notifications)).toEqual([]);
  });

  it("never notifies you about yourself", async () => {
    const ana = await insertUser(db);
    await notify(db, { userId: ana.id, actorId: ana.id, kind: "follow" });
    expect(await countUnread(db, ana.id, { community: false })).toBe(0);
  });
});
