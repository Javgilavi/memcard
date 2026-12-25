import { createECDH, createPublicKey, verify } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serverKeys } from "@memcard/db/schema";
import { createTestDb, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  createPushKeys,
  isPushAddress,
  outboxDir,
  type PushAddress,
  pushKeys,
  sealPush,
  sendPush,
} from "../src/index.ts";

const bytes = (text: string) => Buffer.from(text, "base64url");
const json = (text = "") => JSON.parse(bytes(text).toString());

/** A browser of the standard's example (RFC 8291, section 5). */
const browser = {
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
};
const at = (endpoint: string): PushAddress => ({ endpoint, ...browser });
const phone = at("https://fcm.googleapis.com/fcm/send/abc123");
const config = { keys: createPushKeys(), contact: "https://memcard.test" };

/** A push service that answers with `status`, and what it was sent. */
function service(status = 201) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(null, { status });
  }) as unknown as typeof globalThis.fetch;
  return { calls, fetch };
}

describe("web push", () => {
  it("seals a message exactly as the standard's example does", () => {
    const pair = createECDH("prime256v1");
    pair.setPrivateKey(bytes("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"));
    const sealed = sealPush(
      browser,
      "When I grow up, I want to be a watermelon",
      bytes("DGv6ra1nlYgDCS1FRnbzlw"),
      pair,
    );
    expect(sealed.toString("base64url")).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  it("sends it signed with the site's key, for that service only", async () => {
    const { calls, fetch } = service();
    expect(await sendPush(config, phone, "Hello", { fetch })).toBe("sent");
    const [{ url, init }] = calls as [(typeof calls)[number]];
    expect(url).toBe(phone.endpoint);
    const headers = init.headers as Record<string, string>;
    expect(headers).toMatchObject({ "content-encoding": "aes128gcm", ttl: "86400" });
    expect(Buffer.from(init.body as Uint8Array).toString()).not.toContain("Hello");

    const [, token = "", key = ""] =
      /^vapid t=(.+), k=(.+)$/.exec(headers.authorization ?? "") ?? [];
    expect(key).toBe(config.keys.publicKey);
    const [header, claims, signed = ""] = token.split(".");
    expect(json(header)).toEqual({ typ: "JWT", alg: "ES256" });
    expect(json(claims)).toMatchObject({
      aud: "https://fcm.googleapis.com",
      sub: "https://memcard.test",
    });
    const hours = (json(claims).exp - Date.now() / 1000) / 3600;
    expect(hours).toBeGreaterThan(1);
    // More than a day is refused.
    expect(hours).toBeLessThan(24);
    const point = bytes(key);
    const publicKey = createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: point.subarray(1, 33).toString("base64url"),
        y: point.subarray(33).toString("base64url"),
      },
    });
    const valid = verify(
      "sha256",
      Buffer.from(`${header}.${claims}`),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      bytes(signed),
    );
    expect(valid).toBe(true);
  });

  it("says when a browser is gone, and fails on anything else without naming its address", async () => {
    for (const status of [404, 410])
      expect(await sendPush(config, phone, "Hello", { fetch: service(status).fetch })).toBe("gone");
    await expect(sendPush(config, phone, "Hello", { fetch: service(403).fetch })).rejects.toThrow(
      /^fcm\.googleapis\.com refused a message \(HTTP 403\)$/,
    );
  });

  it("only writes to the push services browsers use", async () => {
    for (const endpoint of [
      phone.endpoint,
      "https://jmt17.google.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/abc",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ])
      expect(isPushAddress(at(endpoint)), endpoint).toBe(true);
    const { calls, fetch } = service();
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com:8443/abc",
      "https://someone@fcm.googleapis.com/abc",
      "https://fcm.googleapis.com.example.test/abc",
      "https://xpush.apple.com/abc",
      "https://localhost/abc",
      "https://169.254.169.254/abc",
      "not an address",
    ])
      expect(await sendPush(config, at(endpoint), "Hello", { fetch }), endpoint).toBe("gone");
    expect(isPushAddress({ ...phone, p256dh: "short" })).toBe(false);
    expect(isPushAddress({ ...phone, auth: "short" })).toBe(false);
    expect(calls).toEqual([]);
  });

  it("keeps messages in a folder in development and tests", async () => {
    expect(outboxDir({ EMAIL_OUTBOX_DIR: "/tmp/x" })).toBe("/tmp/x");
    expect(outboxDir({ EMAIL_OUTBOX_DIR: "/tmp/x", VERCEL: "1" })).toBeNull();
    const outbox = await mkdtemp(join(tmpdir(), "memcard-push-"));
    try {
      const { calls, fetch } = service();
      expect(await sendPush({ outbox }, phone, "Hello", { fetch })).toBe("sent");
      expect(calls).toEqual([]);
      const [file = ""] = await readdir(outbox);
      expect(JSON.parse(await readFile(join(outbox, file), "utf8"))).toEqual({
        endpoint: phone.endpoint,
        message: "Hello",
      });
    } finally {
      await rm(outbox, { recursive: true });
    }
  });
});

describe("the site's push keys", () => {
  const db = createTestDb();
  afterAll(() => db.close());
  beforeEach(() => resetDb(db));
  const SECRET = "test-secret-at-least-16-chars";

  it("are made once, however many servers ask at the same time, and kept sealed", async () => {
    const made = await Promise.all([1, 2, 3].map(() => pushKeys(db, [SECRET])));
    expect(new Set(made.map(({ privateKey }) => privateKey)).size).toBe(1);
    expect(await pushKeys(db, ["a-newer-secret-of-16-chars", SECRET])).toEqual(made[0]);
    const kept = await db.select().from(serverKeys);
    expect(kept).toMatchObject([{ publicKey: made[0]?.publicKey }]);
    expect(kept[0]?.privateKey).not.toContain(made[0]?.privateKey);
  });

  it("are never replaced by a server with another secret", async () => {
    const mine = await pushKeys(db, [SECRET]);
    await expect(pushKeys(db, ["another-secret-of-16-chars"])).rejects.toThrow();
    await expect(pushKeys(db, [])).rejects.toThrow("A server secret is required");
    expect(await pushKeys(db, [SECRET])).toEqual(mine);
  });
});
