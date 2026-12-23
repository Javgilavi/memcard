import { authAccounts, authVerifications, users } from "@memcard/db/schema";
import { createTestDb, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  clearEmailChange,
  confirmEmailChange,
  countActiveResetLinks,
  forgetDeletedAccount,
  HOURLY_LIMITS,
  needsEmailVerification,
  readEmailChange,
  requestEmailChange,
  requireEmailVerification,
  secureLinkedAccount,
  secureResetAccount,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const emailOf = async (id: string) =>
  (await db.select().from(users).where(eq(users.id, id)))[0]?.email;

async function ask(userId: string, email: string, now?: Date) {
  const change = await requestEmailChange(db, userId, email, now);
  if (!change) throw new Error("No link");
  return change;
}

describe("changing the email address", () => {
  it("changes nothing until the link is followed, and then works once", async () => {
    const user = await insertUser(db, { email: "old@example.test" });
    const { email, token } = await ask(user.id, "  New@Example.test ");
    expect(email).toBe("new@example.test");
    expect(await emailOf(user.id)).toBe("old@example.test");
    // The link's secret isn't in the database.
    const rows = await db.select().from(authVerifications);
    expect(JSON.stringify(rows)).not.toContain(token.split(".")[1]);

    expect(await readEmailChange(db, token)).toEqual({ userId: user.id, email });
    expect(await confirmEmailChange(db, token)).toEqual({
      userId: user.id,
      tell: "old@example.test",
    });
    expect(await emailOf(user.id)).toBe("new@example.test");
    expect(await confirmEmailChange(db, token)).toBeNull();
  });

  it("lets someone who mistyped their address at sign-up fix it, and verifies the new one", async () => {
    const user = await insertUser(db, { email: "tpyo@example.test", emailVerified: false });
    await requireEmailVerification(db, user.id);
    const { token } = await ask(user.id, "typo@example.test");
    // Nobody is told at the mistyped address: it may be a stranger's.
    expect(await confirmEmailChange(db, token)).toEqual({ userId: user.id, tell: null });
    expect(await needsEmailVerification(db, user.id)).toBe(false);
  });

  it("refuses forged, replaced and old links", async () => {
    const user = await insertUser(db);
    const other = await insertUser(db);
    const first = await ask(user.id, "a@example.test");
    const second = await ask(user.id, "b@example.test");
    const [, secret] = second.token.split(".");
    const forOther = `${Buffer.from(other.id).toString("base64url")}.${secret}`;
    const nul = `${Buffer.from("\0").toString("base64url")}.x`;
    for (const bad of [first.token, forOther, nul, "", "x", "a.b.c", `${second.token}x`])
      expect(await confirmEmailChange(db, bad)).toBeNull();
    const later = new Date(Date.now() + 61 * 60_000);
    expect(await confirmEmailChange(db, second.token, later)).toBeNull();
    expect(await emailOf(user.id)).toBe(user.email);
  });

  it("never takes another account's address, or says that it exists", async () => {
    const user = await insertUser(db);
    await insertUser(db, { email: "taken@example.test" });
    expect(await requestEmailChange(db, user.id, "taken@example.test")).toBeNull();
    // Taken between asking and following the link.
    const { token } = await ask(user.id, "free@example.test");
    await insertUser(db, { email: "free@example.test" });
    expect(await confirmEmailChange(db, token)).toBeNull();
    expect(await emailOf(user.id)).toBe(user.email);
  });

  it("ends password links sent to the old address", async () => {
    const user = await insertUser(db);
    await db.insert(authVerifications).values({
      id: "reset",
      identifier: "reset-password:abc",
      value: user.id,
      expiresAt: new Date(Date.now() + 60_000),
    });
    await confirmEmailChange(db, (await ask(user.id, "new@example.test")).token);
    expect(await countActiveResetLinks(db, user.id)).toBe(0);
  });

  it("dies with the password that asked for it", async () => {
    // Someone with the old password asks to move the account to their own address; then its owner
    // takes it back in each way there is.
    const now = new Date();
    const stolen = async (n: number) => {
      const user = await insertUser(db);
      await db.insert(authAccounts).values({
        id: `pw${n}`,
        accountId: user.id,
        providerId: "credential",
        userId: user.id,
        password: "old-hash",
        createdAt: now,
        updatedAt: now,
      });
      return { user, token: (await ask(user.id, `thief${n}@example.test`)).token };
    };
    const newHash = (id: string) =>
      db.update(authAccounts).set({ password: "new-hash" }).where(eq(authAccounts.userId, id));

    const reset = await stolen(1);
    await requireEmailVerification(db, reset.user.id);
    await secureResetAccount(db, reset.user.id);
    expect(await confirmEmailChange(db, reset.token)).toBeNull();
    // The emailed link proved the address.
    expect(await needsEmailVerification(db, reset.user.id)).toBe(false);

    const linked = await stolen(2);
    await secureLinkedAccount(db, linked.user.id);
    expect(await confirmEmailChange(db, linked.token)).toBeNull();

    // Even if nothing cleared it: it only works with the password it was asked with.
    const changed = await stolen(3);
    await newHash(changed.user.id);
    expect(await readEmailChange(db, changed.token)).toBeNull();
    expect(await confirmEmailChange(db, changed.token)).toBeNull();

    const cleared = await stolen(4);
    await clearEmailChange(db, cleared.user.id);
    expect(await confirmEmailChange(db, cleared.token)).toBeNull();
    for (const { user } of [reset, linked, changed, cleared])
      expect(await emailOf(user.id)).toBe(user.email);
  });

  it("checks the address, limits the emails and goes with the account", async () => {
    const user = await insertUser(db);
    const invalid = expect.objectContaining({ code: "invalid" });
    await expect(requestEmailChange(db, user.id, "nope")).rejects.toEqual(invalid);
    await expect(requestEmailChange(db, user.id, user.email)).rejects.toEqual(invalid);
    for (let i = 0; i < HOURLY_LIMITS["verify-email"]; i++)
      await ask(user.id, `new${i}@example.test`);
    await expect(requestEmailChange(db, user.id, "x@example.test")).rejects.toEqual(
      expect.objectContaining({ code: "rate_limited" }),
    );
    await forgetDeletedAccount(db, user.id);
    expect(await db.select().from(authVerifications)).toEqual([]);
  });
});
