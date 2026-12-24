import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addComment,
  addToList,
  blockUser,
  createCommunityReply,
  createCommunityThread,
  createList,
  exportAccountData,
  follow,
  getCommunityThread,
  hasBlocked,
  isBlockedEitherWay,
  isFollowing,
  likeReview,
  listBlockedUsers,
  listComments,
  listCommunityThreads,
  listFeed,
  listFrontPageReviews,
  listGameReviews,
  listInbox,
  listListsWithGame,
  logSave,
  toggleCommunityFollow,
  unblockUser,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const say = (body: string) => ({ body, hasSpoilers: false });

async function review(authorId: string, gameId: string) {
  return logSave(db, authorId, {
    gameId,
    rating: 8,
    review: { body: `A review by ${authorId}`, hasSpoilers: false },
  });
}

describe("blocking", () => {
  it("removes follows and notifications either way, and lists who you blocked", async () => {
    const me = await insertUser(db);
    const them = await insertUser(db, { handle: "them" });
    await follow(db, me.id, them.id);
    await follow(db, them.id, me.id);

    await blockUser(db, me.id, them.id);
    await blockUser(db, me.id, them.id);
    expect(await isFollowing(db, me.id, them.id)).toBe(false);
    expect(await isFollowing(db, them.id, me.id)).toBe(false);
    expect(await listInbox(db, me.id, { community: false })).toEqual([]);
    expect(await listInbox(db, them.id, { community: false })).toEqual([]);

    expect((await listBlockedUsers(db, me.id)).map((u) => u.handle)).toEqual(["them"]);
    // Private: the blocked player's list is empty, and only the blocker's direction counts.
    expect(await listBlockedUsers(db, them.id)).toEqual([]);
    expect(await hasBlocked(db, me.id, them.id)).toBe(true);
    expect(await hasBlocked(db, them.id, me.id)).toBe(false);
    expect(await isBlockedEitherWay(db, them.id, me.id)).toBe(true);
    await expect(blockUser(db, me.id, me.id)).rejects.toMatchObject({ code: "invalid" });
    await expect(blockUser(db, me.id, "nobody")).rejects.toMatchObject({ code: "not_found" });

    expect((await exportAccountData(db, me.id)).blocked).toEqual([
      { handle: "them", since: expect.any(Date) },
    ]);
    expect((await exportAccountData(db, them.id)).blocked).toEqual([]);
  });

  it("stops follows, likes, comments and replies in both directions", async () => {
    const me = await insertUser(db);
    const them = await insertUser(db);
    const game = await insertGame(db);
    const mine = await review(me.id, game.id);
    const theirs = await review(them.id, game.id);
    const thread = await createCommunityThread(db, me.id, {
      gameId: game.id,
      kind: "question",
      title: "Where is the hidden door?",
      body: "I looked everywhere on the northern wall already.",
    });
    const theirThread = await createCommunityThread(db, them.id, {
      gameId: game.id,
      kind: "debate",
      title: "Best ending of the game?",
      body: "Let's argue about it properly this time, please.",
    });
    await blockUser(db, me.id, them.id);

    for (const [actor, target, save, threadId] of [
      [them, me, mine, thread.id],
      [me, them, theirs, theirThread.id],
    ] as const) {
      await expect(follow(db, actor.id, target.id)).rejects.toMatchObject({ code: "forbidden" });
      await expect(likeReview(db, actor.id, save.id)).rejects.toMatchObject({ code: "forbidden" });
      await expect(addComment(db, actor.id, { saveId: save.id }, say("Hi"))).rejects.toMatchObject({
        code: "forbidden",
      });
      await expect(
        createCommunityReply(db, actor.id, threadId, { body: "Hello there" }),
      ).rejects.toMatchObject({ code: "forbidden" });
    }

    await unblockUser(db, me.id, them.id);
    await follow(db, them.id, me.id);
    await likeReview(db, them.id, mine.id);
    expect(await isFollowing(db, them.id, me.id)).toBe(true);
  });

  it("keeps each one's reviews and comments out of the other's view", async () => {
    const me = await insertUser(db);
    const them = await insertUser(db);
    const friend = await insertUser(db);
    const game = await insertGame(db);
    const mine = await review(me.id, game.id);
    const theirs = await review(them.id, game.id);
    const friends = await review(friend.id, game.id);
    await addComment(db, them.id, { saveId: friends.id }, say("Their comment"));
    await addComment(db, me.id, { saveId: friends.id }, say("My comment"));
    const thread = await createCommunityThread(db, friend.id, {
      gameId: game.id,
      kind: "debate",
      title: "Best ending of the game?",
      body: "Let's argue about it properly this time, please.",
    });
    await createCommunityReply(db, them.id, thread.id, { body: "Their reply" });
    await createCommunityReply(db, me.id, thread.id, { body: "My reply" });
    await follow(db, me.id, friend.id);

    await blockUser(db, me.id, them.id);

    const ids = (rows: { saveId: string }[]) => rows.map((r) => r.saveId).sort();
    expect(ids(await listGameReviews(db, game.id, { viewerId: me.id }))).toEqual(
      [mine.id, friends.id].sort(),
    );
    expect(ids(await listGameReviews(db, game.id, { viewerId: them.id }))).toEqual(
      [theirs.id, friends.id].sort(),
    );
    expect(ids(await listGameReviews(db, game.id))).toHaveLength(3);
    expect(ids(await listFrontPageReviews(db, 10, { viewerId: them.id }))).not.toContain(mine.id);

    const bodies = async (viewerId: string) =>
      (await listComments(db, { saveId: friends.id }, { viewerId })).map((c) => c.body);
    expect(await bodies(me.id)).toEqual(["My comment"]);
    expect(await bodies(them.id)).toEqual(["Their comment"]);
    expect(await bodies(friend.id)).toEqual(["Their comment", "My comment"]);

    const replies = async (viewerId: string) =>
      (await getCommunityThread(db, thread.id, viewerId))?.replies.map((r) => r.body);
    expect(await replies(me.id)).toEqual(["My reply"]);
    expect(await replies(them.id)).toEqual(["Their reply"]);

    // The friend's save stays in my feed; nothing of theirs could reach it.
    expect((await listFeed(db, me.id)).map((f) => f.saveId)).toEqual([friends.id]);
  });

  it("doesn't tell a thread's followers about replies from someone they blocked", async () => {
    const host = await insertUser(db);
    const me = await insertUser(db);
    const them = await insertUser(db);
    const game = await insertGame(db);
    const thread = await createCommunityThread(db, host.id, {
      gameId: game.id,
      kind: "debate",
      title: "Best ending of the game?",
      body: "Let's argue about it properly this time, please.",
    });
    await toggleCommunityFollow(db, me.id, thread.id);
    await blockUser(db, me.id, them.id);
    await createCommunityReply(db, them.id, thread.id, { body: "Hello there" });
    expect(await listInbox(db, me.id, { community: true })).toEqual([]);
    expect(await listInbox(db, host.id, { community: true })).toHaveLength(1);
  });

  it("doesn't tell blocked commenters when the review's author answers", async () => {
    const author = await insertUser(db);
    const them = await insertUser(db);
    const game = await insertGame(db);
    const save = await review(author.id, game.id);
    await addComment(db, them.id, { saveId: save.id }, say("First!"));
    await blockUser(db, them.id, author.id);
    await addComment(db, author.id, { saveId: save.id }, say("Thanks"));
    expect(await listInbox(db, them.id, { community: false })).toEqual([]);
  });

  it("keeps shelves and discussions of blocked players off game pages and thread lists", async () => {
    const me = await insertUser(db);
    const them = await insertUser(db);
    const friend = await insertUser(db);
    const game = await insertGame(db);
    const shelf = async (ownerId: string) => {
      const list = await createList(db, ownerId, { title: `Shelf of ${ownerId}` });
      await addToList(db, ownerId, list.id, game.id);
      return list.id;
    };
    const thread = async (authorId: string, title: string) =>
      (
        await createCommunityThread(db, authorId, {
          gameId: game.id,
          kind: "debate",
          title,
          body: "Let's argue about it properly this time, please.",
        })
      ).id;
    const myShelf = await shelf(me.id);
    const theirShelf = await shelf(them.id);
    const friendsShelf = await shelf(friend.id);
    const myThread = await thread(me.id, "My thread about the ending");
    const theirThread = await thread(them.id, "Their thread about the ending");
    const friendsThread = await thread(friend.id, "A friend's thread about it");
    await createCommunityReply(db, them.id, friendsThread, { body: "Their reply" });
    await createCommunityReply(db, me.id, friendsThread, { body: "My reply" });

    // Blocked by them: works the same in both directions.
    await blockUser(db, them.id, me.id);

    const shelves = async (viewerId?: string) =>
      (await listListsWithGame(db, game.id, { viewerId })).map((l) => l.id).sort();
    expect(await shelves(me.id)).toEqual([myShelf, friendsShelf].sort());
    expect(await shelves(them.id)).toEqual([theirShelf, friendsShelf].sort());
    expect(await shelves()).toHaveLength(3);

    const threads = async (viewerId?: string) =>
      (await listCommunityThreads(db, { gameId: game.id, viewerId })).threads;
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();
    expect(ids(await threads(me.id))).toEqual([myThread, friendsThread].sort());
    expect(ids(await threads(them.id))).toEqual([theirThread, friendsThread].sort());
    expect(await threads()).toHaveLength(3);
    // The reply counts match what each one sees inside the thread.
    const count = async (viewerId?: string) =>
      (await threads(viewerId)).find((t) => t.id === friendsThread)?.replyCount;
    expect(await count(me.id)).toBe(1);
    expect(await count(friend.id)).toBe(2);
    expect(await count()).toBe(2);
    expect(
      ids((await listCommunityThreads(db, { authorId: them.id, viewerId: me.id })).threads),
    ).toEqual([]);
  });
});
