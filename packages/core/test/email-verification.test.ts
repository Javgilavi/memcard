import { users } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addComment,
  addSession,
  addToList,
  avatarKeyPrefix,
  clearEmailVerification,
  createCommunityReply,
  createCommunityThread,
  createList,
  forgetDeletedAccount,
  getList,
  importRows,
  logSave,
  needsEmailVerification,
  requireEmailVerification,
  setAvatar,
  setListItemNote,
  updateList,
  updateProfile,
  updateSave,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const unverified = expect.objectContaining({ code: "unverified" });
const review = { body: "Loved the soundtrack.", hasSpoilers: false };

async function newSignUp() {
  const user = await insertUser(db);
  await requireEmailVerification(db, user.id);
  return user;
}

describe("email verification", () => {
  it("treats accounts without a pending mark (older ones, social sign-ins) as verified", async () => {
    const old = await insertUser(db, { emailVerified: false });
    expect(await needsEmailVerification(db, old.id)).toBe(false);
    const game = await insertGame(db);
    await logSave(db, old.id, { gameId: game.id, rating: 8, review });
  });

  it("lets a new account log and rate privately, but not write anything public", async () => {
    const user = await newSignUp();
    const game = await insertGame(db);
    expect(await needsEmailVerification(db, user.id)).toBe(true);

    const save = await logSave(db, user.id, { gameId: game.id, rating: 7, status: "finished" });
    await updateSave(db, user.id, save.id, { rating: 9 });
    await addSession(db, user.id, save.id, { playedOn: "2026-10-01", minutes: 60, note: "" });

    await expect(logSave(db, user.id, { gameId: game.id, review })).rejects.toEqual(unverified);
    await expect(updateSave(db, user.id, save.id, { review })).rejects.toEqual(unverified);
    await expect(
      addSession(db, user.id, save.id, { playedOn: "2026-10-01", minutes: 60, note: "Hi" }),
    ).rejects.toEqual(unverified);
    await expect(createList(db, user.id, { title: "Best" })).rejects.toEqual(unverified);
    await expect(
      createCommunityThread(db, user.id, {
        gameId: game.id,
        kind: "question",
        title: "Any tips please?",
        body: "What should I know before starting?",
      }),
    ).rejects.toEqual(unverified);
    await expect(
      updateProfile(db, user.id, { name: user.name, handle: "ana_new", bio: "Buy cheap gold" }),
    ).rejects.toEqual(unverified);
    // An import goes through without its reviews, and says how many it held back.
    const other = await insertGame(db, { title: "Celeste" });
    const imported = await importRows(db, user.id, [
      { gameId: other.id, status: "finished", rating: 8, review: "Great" },
    ]);
    expect(imported).toMatchObject({ saved: 1, reviewsHeld: 1 });
    await expect(
      updateProfile(db, user.id, { name: "Free gold here", handle: user.handle, bio: "" }),
    ).rejects.toEqual(unverified);
    await expect(
      setAvatar(db, user.id, `/media/avatars/${avatarKeyPrefix(user.id)}-0123456789ab.webp`),
    ).rejects.toEqual(unverified);
    // Without public text these go through.
    await updateProfile(db, user.id, { name: user.name, handle: "ana_new", bio: "" });
    await setAvatar(db, user.id, "preset:slime");
  });

  it("blocks comments and community replies until verified, then allows them", async () => {
    const author = await insertUser(db);
    const user = await newSignUp();
    const game = await insertGame(db);
    const save = await logSave(db, author.id, { gameId: game.id, rating: 8, review });
    const thread = await createCommunityThread(db, author.id, {
      gameId: game.id,
      kind: "question",
      title: "Best route here?",
      body: "Which way do you go at the fork?",
    });

    await expect(addComment(db, user.id, { saveId: save.id }, { body: "Agreed!" })).rejects.toEqual(
      unverified,
    );
    await expect(createCommunityReply(db, user.id, thread.id, { body: "Left." })).rejects.toEqual(
      unverified,
    );

    // Following the link sets the flag; the mark goes too.
    await db.update(users).set({ emailVerified: true }).where(eq(users.id, user.id));
    expect(await needsEmailVerification(db, user.id)).toBe(false);
    await clearEmailVerification(db, user.id);
    await addComment(db, user.id, { saveId: save.id }, { body: "Agreed!" });
    await createCommunityReply(db, user.id, thread.id, { body: "Left." });
  });

  it("guards shelf notes, and a verified account can write them", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    const list = await createList(db, user.id, { title: "Cosy" });
    await requireEmailVerification(db, user.id);
    await addToList(db, user.id, list.id, game.id);
    await expect(setListItemNote(db, user.id, list.id, game.id, "So calm")).rejects.toEqual(
      unverified,
    );
    await clearEmailVerification(db, user.id);
    await setListItemNote(db, user.id, list.id, game.id, "So calm");
  });

  it("lets a new account keep private shelves, and asks before they go public", async () => {
    const user = await newSignUp();
    const game = await insertGame(db);
    const list = await createList(db, user.id, { title: "For me", isPrivate: true }, game.id);
    await setListItemNote(db, user.id, list.id, game.id, "So calm");
    await updateList(db, user.id, list.id, { title: "Just for me" });
    await expect(
      updateList(db, user.id, list.id, { title: "For all", isPrivate: false }),
    ).rejects.toEqual(unverified);
    expect(await getList(db, list.id)).toBeNull();
    await clearEmailVerification(db, user.id);
    await updateList(db, user.id, list.id, { title: "For all", isPrivate: false });
    expect(await getList(db, list.id)).toMatchObject({ title: "For all" });
  });

  it("drops the mark with the account", async () => {
    const user = await newSignUp();
    await forgetDeletedAccount(db, user.id);
    await db.delete(users).where(eq(users.id, user.id));
    expect(await needsEmailVerification(db, user.id)).toBe(false);
  });
});
