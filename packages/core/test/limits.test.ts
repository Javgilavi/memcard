import { authVerifications } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { like } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  assertWithinLimit,
  CoreError,
  forgetDeletedAccount,
  HOURLY_LIMITS,
  likeReview,
  logSave,
  setStatus,
  unlikeReview,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const now = new Date("2026-10-14T12:00:00Z");
const inMinutes = (m: number) => new Date(now.getTime() + m * 60_000);

const limited = expect.objectContaining({ code: "rate_limited" });

describe("hourly write limits", () => {
  it("allows the limit in an hour, refuses the next, and starts again after the hour", async () => {
    const user = await insertUser(db);
    const max = HOURLY_LIMITS["verify-email"];
    for (let i = 0; i < max; i++)
      await assertWithinLimit(db, user.id, "verify-email", inMinutes(i));
    await expect(assertWithinLimit(db, user.id, "verify-email", inMinutes(10))).rejects.toEqual(
      limited,
    );
    // Refused attempts don't move the hour: it still ends 60 minutes after the first.
    await expect(assertWithinLimit(db, user.id, "verify-email", inMinutes(59))).rejects.toEqual(
      limited,
    );
    await assertWithinLimit(db, user.id, "verify-email", inMinutes(60));
  });

  it("counts each account and each action on its own", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    for (let i = 0; i < HOURLY_LIMITS["verify-email"]; i++)
      await assertWithinLimit(db, ana.id, "verify-email", now);
    await expect(assertWithinLimit(db, ana.id, "verify-email", now)).rejects.toBeInstanceOf(
      CoreError,
    );
    await assertWithinLimit(db, ben.id, "verify-email", now);
    await assertWithinLimit(db, ana.id, "like", now);
  });

  it("holds under parallel requests", async () => {
    const user = await insertUser(db);
    const max = HOURLY_LIMITS.upload;
    const results = await Promise.allSettled(
      Array.from({ length: max + 5 }, () => assertWithinLimit(db, user.id, "upload", now)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(max);
  });

  it("stops undo-redo loops, which leave no rows to count", async () => {
    const author = await insertUser(db);
    const fan = await insertUser(db);
    const game = await insertGame(db);
    const save = await logSave(db, author.id, {
      gameId: game.id,
      rating: 8,
      review: { body: "Lovely.", hasSpoilers: false },
    });
    for (let i = 0; i < HOURLY_LIMITS.like / 2; i++) {
      await likeReview(db, fan.id, save.id);
      await unlikeReview(db, fan.id, save.id);
    }
    await expect(likeReview(db, fan.id, save.id)).rejects.toEqual(limited);
  });

  it("guards statuses, and saves don't use up the status limit", async () => {
    const user = await insertUser(db);
    const game = await insertGame(db);
    await logSave(db, user.id, { gameId: game.id, status: "finished" });
    for (let i = 1; i < HOURLY_LIMITS.status; i++) await assertWithinLimit(db, user.id, "status");
    await setStatus(db, user.id, game.id, "playing");
    await expect(setStatus(db, user.id, game.id, null)).rejects.toEqual(limited);
  });

  it("forgets a deleted account's counters", async () => {
    const user = await insertUser(db);
    await assertWithinLimit(db, user.id, "like");
    await assertWithinLimit(db, user.id, "follow");
    await forgetDeletedAccount(db, user.id);
    const left = await db
      .select()
      .from(authVerifications)
      .where(like(authVerifications.identifier, `rate:%`));
    expect(left).toHaveLength(0);
  });
});
