import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { emailConfigFromEnv, parseSender, sendEmail } from "../src/index.ts";

const message = {
  to: "player@example.test",
  subject: "Reset your password",
  text: "Open this link",
  html: "<p>Open this link</p>",
};

/** A fetch that records each call and answers with `status`. */
function fakeFetch(status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response("{}", { status });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("email settings", () => {
  it("reads the sender with or without a name", () => {
    expect(parseSender("memcard <hello@example.test>")).toEqual({
      email: "hello@example.test",
      name: "memcard",
    });
    expect(parseSender('"Javier from memcard" <j@example.test>')).toEqual({
      email: "j@example.test",
      name: "Javier from memcard",
    });
    expect(parseSender("j@example.test")).toEqual({ email: "j@example.test", name: "memcard" });
    expect(parseSender("not an address")).toBeNull();
    expect(parseSender("Name <no-closing@example.test")).toBeNull();
    // Long runs of spaces are handled in linear time.
    expect(parseSender(`${" ".repeat(50_000)}x`)).toBeNull();
  });

  it("needs a key and a sender; the outbox needs neither", () => {
    expect(emailConfigFromEnv({})).toBeNull();
    expect(emailConfigFromEnv({ BREVO_API_KEY: "k" })).toBeNull();
    expect(emailConfigFromEnv({ BREVO_API_KEY: "k", EMAIL_FROM: "a@b.test" })).toMatchObject({
      provider: "brevo",
    });
    expect(emailConfigFromEnv({ RESEND_API_KEY: "k", EMAIL_FROM: "a@b.test" })).toMatchObject({
      provider: "resend",
    });
    expect(emailConfigFromEnv({ EMAIL_OUTBOX_DIR: "/tmp/x" })).toMatchObject({
      provider: "outbox",
    });
    // The outbox never replaces real sending.
    expect(
      emailConfigFromEnv({
        EMAIL_OUTBOX_DIR: "/tmp/x",
        BREVO_API_KEY: "k",
        EMAIL_FROM: "a@b.test",
      }),
    ).toMatchObject({ provider: "brevo" });
    expect(emailConfigFromEnv({ EMAIL_OUTBOX_DIR: "/tmp/x", VERCEL: "1" })).toBeNull();
  });
});

describe("sendEmail", () => {
  it("sends through Brevo with the key in its header", async () => {
    const { fn, calls } = fakeFetch();
    const config = emailConfigFromEnv({ BREVO_API_KEY: "brevo-key", EMAIL_FROM: "m <m@b.test>" })!;
    await sendEmail(config, message, { fetch: fn });
    expect(calls[0]?.url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((calls[0]!.init.headers as Record<string, string>)["api-key"]).toBe("brevo-key");
    expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({
      sender: { email: "m@b.test", name: "m" },
      to: [{ email: "player@example.test" }],
      subject: "Reset your password",
    });
  });

  it("sends through Resend with a bearer token", async () => {
    const { fn, calls } = fakeFetch();
    const config = emailConfigFromEnv({ RESEND_API_KEY: "re_key", EMAIL_FROM: "m@b.test" })!;
    await sendEmail(config, message, { fetch: fn });
    expect(calls[0]?.url).toBe("https://api.resend.com/emails");
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe("Bearer re_key");
    expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({
      from: "memcard <m@b.test>",
      to: ["player@example.test"],
    });
  });

  it("passes extra headers such as List-Unsubscribe to both providers", async () => {
    const headers = { "List-Unsubscribe": "<https://m.test/u/x>" };
    for (const env of [{ BREVO_API_KEY: "k" }, { RESEND_API_KEY: "k" }]) {
      const { fn, calls } = fakeFetch();
      const config = emailConfigFromEnv({ ...env, EMAIL_FROM: "m@b.test" })!;
      await sendEmail(config, { ...message, headers }, { fetch: fn });
      expect(JSON.parse(calls[0]!.init.body as string).headers).toEqual(headers);
    }
    const { fn, calls } = fakeFetch();
    await sendEmail(emailConfigFromEnv({ BREVO_API_KEY: "k", EMAIL_FROM: "m@b.test" })!, message, {
      fetch: fn,
    });
    expect(JSON.parse(calls[0]!.init.body as string)).not.toHaveProperty("headers");
  });

  it("reports a Resend refusal too", async () => {
    const config = emailConfigFromEnv({ RESEND_API_KEY: "re_secret", EMAIL_FROM: "m@b.test" })!;
    const error = await sendEmail(config, message, { fetch: fakeFetch(403).fn }).catch((e) => e);
    expect(error.message).toContain("403");
    expect(error.message).not.toContain("re_secret");
  });

  it("reports a refusal without revealing the key", async () => {
    const config = emailConfigFromEnv({ BREVO_API_KEY: "secret-key", EMAIL_FROM: "m@b.test" })!;
    const error = await sendEmail(config, message, { fetch: fakeFetch(401).fn }).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain("401");
    expect(error.message).not.toContain("secret-key");
  });

  describe("outbox", () => {
    let dir: string;
    afterEach(() => rm(dir, { recursive: true, force: true }));

    it("writes each email to a file instead of sending it", async () => {
      dir = await mkdtemp(join(tmpdir(), "memcard-outbox-"));
      await sendEmail(emailConfigFromEnv({ EMAIL_OUTBOX_DIR: dir })!, message);
      const [file] = await readdir(dir);
      expect(JSON.parse(await readFile(join(dir, file!), "utf8"))).toMatchObject(message);
    });
  });
});
