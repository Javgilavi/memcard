import { authVerifications } from "@memcard/db/schema";
import { createTestDb, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  clearResetLinks,
  countActiveResetLinks,
  MAX_ACTIVE_RESET_LINKS,
  MAX_RESET_EMAILS_PER_DAY,
  mayEmailResetLink,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const now = new Date("2026-10-14T12:00:00Z");
const inMinutes = (m: number) => new Date(now.getTime() + m * 60_000);

async function link(userId: string, expiresAt: Date, kind = "reset-password", createdAt = now) {
  await db.insert(authVerifications).values({
    id: crypto.randomUUID(),
    identifier: `${kind}:${crypto.randomUUID()}`,
    value: userId,
    expiresAt,
    createdAt,
  });
}

describe("reset link limit", () => {
  it("counts only this account's unexpired reset links", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    await link(user.id, inMinutes(30));
    await link(user.id, inMinutes(-1)); // expired
    await link(user.id, inMinutes(30), "email-verification"); // another kind
    await link(other.id, inMinutes(30));
    expect(await countActiveResetLinks(db, user.id, now)).toBe(1);
  });

  it("emails the first three links in an hour, then stops until one expires", async () => {
    const user = await insertUser(db);
    for (let i = 1; i <= MAX_ACTIVE_RESET_LINKS; i++) {
      await link(user.id, inMinutes(60));
      expect(await mayEmailResetLink(db, user.id, now)).toBe(true);
    }
    await link(user.id, inMinutes(60));
    expect(await mayEmailResetLink(db, user.id, now)).toBe(false);
    // An hour later they've all expired, and the next request is sent again.
    expect(await mayEmailResetLink(db, user.id, inMinutes(61))).toBe(true);
  });

  it("stops for everyone once the site has sent its daily quota", async () => {
    const users = await Promise.all(
      Array.from({ length: Math.ceil(MAX_RESET_EMAILS_PER_DAY / 3) + 1 }, () => insertUser(db)),
    );
    let made = 0;
    for (const user of users) {
      for (let i = 0; i < 3 && made < MAX_RESET_EMAILS_PER_DAY; i++, made++) {
        await link(user.id, inMinutes(60));
      }
    }
    const fresh = await insertUser(db);
    await link(fresh.id, inMinutes(60));
    expect(await mayEmailResetLink(db, fresh.id, now)).toBe(false);
    // Links made more than a day ago no longer count.
    expect(await mayEmailResetLink(db, fresh.id, inMinutes(24 * 60 + 1))).toBe(true);
  });

  it("clears every reset link for the account, and only those", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    await link(user.id, inMinutes(30));
    await link(user.id, inMinutes(30));
    await link(user.id, inMinutes(30), "email-verification");
    await link(other.id, inMinutes(30));
    await clearResetLinks(db, user.id);
    expect(await countActiveResetLinks(db, user.id, now)).toBe(0);
    expect(await countActiveResetLinks(db, other.id, now)).toBe(1);
  });
});
