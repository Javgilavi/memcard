import { authVerifications } from "@memcard/db/schema";
import { createTestDb, insertUser, resetDb } from "@memcard/db/testing";
import { like } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  clearResetLinks,
  countActiveResetLinks,
  discardResetLink,
  MAX_RESET_EMAILS_PER_ACCOUNT_HOUR,
  MAX_RESET_EMAILS_PER_DAY,
  reserveResetEmail,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const now = new Date("2026-10-14T12:00:00Z");
const inMinutes = (m: number) => new Date(now.getTime() + m * 60_000);

/** A reset link as Better Auth stores it. */
async function link(userId: string, token = crypto.randomUUID(), expiresAt = inMinutes(60)) {
  await db.insert(authVerifications).values({
    id: crypto.randomUUID(),
    identifier: `reset-password:${token}`,
    value: userId,
    expiresAt,
  });
  return token;
}

describe("reset email limits", () => {
  it("sends three an hour per account, then waits for the hour to pass", async () => {
    const user = await insertUser(db);
    for (let i = 0; i < MAX_RESET_EMAILS_PER_ACCOUNT_HOUR; i++) {
      expect(await reserveResetEmail(db, user.id, inMinutes(i))).toBe("send");
    }
    expect(await reserveResetEmail(db, user.id, inMinutes(5))).toBe("account-limit");
    expect(await reserveResetEmail(db, user.id, inMinutes(61))).toBe("send");
  });

  it("counts only emails sent, so refused requests can't use up the site's quota", async () => {
    const attacked = await insertUser(db);
    const bystander = await insertUser(db);
    // Hundreds of requests for one account send three and record only those.
    for (let i = 0; i < 300; i++) await reserveResetEmail(db, attacked.id, now);
    const marks = await db
      .select()
      .from(authVerifications)
      .where(like(authVerifications.identifier, "reset-email-sent:%"));
    expect(marks).toHaveLength(MAX_RESET_EMAILS_PER_ACCOUNT_HOUR);
    expect(await reserveResetEmail(db, bystander.id, now)).toBe("send");
  });

  it("stops for everyone once the site has sent its daily quota", async () => {
    const users = await Promise.all(
      Array.from({ length: Math.ceil(MAX_RESET_EMAILS_PER_DAY / 3) }, () => insertUser(db)),
    );
    let sent = 0;
    for (const user of users) {
      for (let i = 0; i < 3 && sent < MAX_RESET_EMAILS_PER_DAY; i++, sent++) {
        expect(await reserveResetEmail(db, user.id, now)).toBe("send");
      }
    }
    const late = await insertUser(db);
    expect(await reserveResetEmail(db, late.id, now)).toBe("site-limit");
    expect(await reserveResetEmail(db, late.id, inMinutes(24 * 60 + 1))).toBe("send");
  });
});

describe("reset links", () => {
  it("discards a link that won't be emailed", async () => {
    const user = await insertUser(db);
    const kept = await link(user.id);
    const dropped = await link(user.id);
    await discardResetLink(db, dropped);
    expect(await countActiveResetLinks(db, user.id, now)).toBe(1);
    await discardResetLink(db, kept);
    expect(await countActiveResetLinks(db, user.id, now)).toBe(0);
  });

  it("clears every reset link for the account after a reset, and keeps the limits", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    await link(user.id);
    await link(user.id);
    await link(other.id);
    for (let i = 0; i < 3; i++) await reserveResetEmail(db, user.id, now);
    await clearResetLinks(db, user.id);
    expect(await countActiveResetLinks(db, user.id, now)).toBe(0);
    expect(await countActiveResetLinks(db, other.id, now)).toBe(1);
    expect(await reserveResetEmail(db, user.id, now)).toBe("account-limit");
  });
});
