import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  acceptCommunityReply,
  createCommunityReply,
  createCommunityThread,
  deleteCommunityThread,
  getCommunityThread,
  getGameSlug,
  listCommunityNotifications,
  listCommunityThreads,
  reportCommunityContent,
  toggleCommunityBookmark,
  toggleCommunityHelpful,
  updateCommunityThread,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

async function newThread(
  authorId: string,
  gameId: string,
  kind: "question" | "guide" = "question",
) {
  return createCommunityThread(db, authorId, {
    gameId,
    kind,
    topic: "tips",
    title: "Where is the hidden passage?",
    body: "I searched the northern wall but still cannot find the entrance.",
    hasSpoilers: true,
  });
}

describe("community discussions", () => {
  it("lists discussions by game and restricts edits to their author", async () => {
    const owner = await insertUser(db);
    const other = await insertUser(db);
    const game = await insertGame(db);
    const secondGame = await insertGame(db);
    const thread = await newThread(owner.id, game.id);
    const list = await listCommunityThreads(db, { gameId: game.id });
    expect(list.threads.map((item) => item.id)).toEqual([thread.id]);
    expect(list.threads[0]?.hasSpoilers).toBe(true);
    expect((await listCommunityThreads(db, { gameId: secondGame.id })).threads).toEqual([]);
    await expect(
      updateCommunityThread(db, other.id, thread.id, {
        kind: "question",
        topic: "tips",
        title: "An unrelated title",
        body: "An unrelated body with enough words to pass validation.",
        hasSpoilers: false,
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("keeps a discussion and a reply once when they're sent again", async () => {
    const owner = await insertUser(db);
    const other = await insertUser(db);
    const game = await insertGame(db);
    const thread = await newThread(owner.id, game.id);
    expect((await newThread(owner.id, game.id)).id).toBe(thread.id);
    expect((await newThread(other.id, game.id)).id).not.toBe(thread.id);

    const reply = (body: string) => createCommunityReply(db, other.id, thread.id, { body });
    const first = await reply("Behind the waterfall.");
    expect((await reply("Behind the waterfall.")).id).toBe(first.id);
    expect((await reply("Or was it the chapel?")).id).not.toBe(first.id);
    expect(await listCommunityNotifications(db, owner.id)).toHaveLength(2);
  });

  it("finds discussions by their words and by the game they're about", async () => {
    const owner = await insertUser(db);
    const pokemon = await insertGame(db, { title: "Pokémon Emerald" });
    const thread = await newThread(owner.id, pokemon.id);
    await newThread(owner.id, (await insertGame(db, { title: "Celeste" })).id);
    const found = async (query: string) =>
      (await listCommunityThreads(db, { query })).threads.map(({ id }) => id);

    expect(await found("pokemon")).toEqual([thread.id]);
    // Every word, wherever it is: the game's title, the discussion's, or its text.
    expect(await found("EMERALD passage northern")).toEqual([thread.id]);
    expect(await found("emerald dragon")).toEqual([]);
    expect(await found("hidden")).toHaveLength(2);
    // Signs are looked for as they are, not as wildcards.
    expect(await found("%")).toHaveLength(2);
    expect(await found("100_percent")).toEqual([]);
  });

  it("says which game a changed or deleted discussion was about, so its page can be refreshed", async () => {
    const owner = await insertUser(db);
    const game = await insertGame(db);
    const thread = await newThread(owner.id, game.id);
    const changed = await updateCommunityThread(db, owner.id, thread.id, {
      kind: "question",
      topic: "tips",
      title: "Where is the other hidden passage?",
      body: "I found the first one, but the map shows a second entrance.",
      hasSpoilers: false,
    });
    expect(changed).toEqual({ gameId: game.id });
    expect((await getCommunityThread(db, thread.id))?.title).toBe(
      "Where is the other hidden passage?",
    );
    expect(await getGameSlug(db, { threadId: thread.id })).toBe(game.slug);
    expect(await deleteCommunityThread(db, owner.id, thread.id)).toEqual({ gameId: game.id });
    expect((await listCommunityThreads(db, { gameId: game.id })).threads).toEqual([]);
    expect(await getGameSlug(db, { threadId: thread.id })).toBeNull();
    expect(await getGameSlug(db, { gameId: game.id })).toBe(game.slug);
  });

  it("notifies followers and lets the question author accept one reply", async () => {
    const owner = await insertUser(db);
    const helper = await insertUser(db);
    const game = await insertGame(db);
    const thread = await newThread(owner.id, game.id);
    const reply = await createCommunityReply(db, helper.id, thread.id, {
      body: "Try the wall behind the waterfall.",
      hasSpoilers: true,
    });
    expect((await listCommunityNotifications(db, owner.id)).map((item) => item.kind)).toEqual([
      "reply",
    ]);
    await expect(acceptCommunityReply(db, helper.id, thread.id, reply.id)).rejects.toMatchObject({
      code: "forbidden",
    });
    await acceptCommunityReply(db, owner.id, thread.id, reply.id);
    expect((await getCommunityThread(db, thread.id))?.replies[0]?.isAccepted).toBe(true);
    expect((await listCommunityNotifications(db, helper.id))[0]?.kind).toBe("accepted");
  });

  it("supports bookmarks, helpful guides, and reports", async () => {
    const author = await insertUser(db);
    const reader = await insertUser(db);
    const game = await insertGame(db);
    const thread = await newThread(author.id, game.id, "guide");
    await toggleCommunityBookmark(db, reader.id, thread.id);
    expect(
      (await listCommunityThreads(db, { viewerId: reader.id, scope: "saved" })).threads,
    ).toHaveLength(1);
    await toggleCommunityHelpful(db, reader.id, thread.id);
    expect((await getCommunityThread(db, thread.id, reader.id))?.helpfulCount).toBe(1);
    await expect(toggleCommunityHelpful(db, author.id, thread.id)).rejects.toMatchObject({
      code: "invalid",
    });
    await reportCommunityContent(db, reader.id, thread.id, null, { reason: "spoiler" });
    await reportCommunityContent(db, reader.id, thread.id, null, { reason: "spoiler" });
    await expect(
      reportCommunityContent(db, author.id, thread.id, null, { reason: "spam" }),
    ).rejects.toMatchObject({
      code: "invalid",
    });
  });
});
