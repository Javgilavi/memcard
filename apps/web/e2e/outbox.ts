import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

/**
 * Where the e2e server writes emails instead of sending them: EMAIL_OUTBOX_DIR in
 * playwright.config.ts, relative to the server's folder (apps/web), next to e2e/.
 */
const outboxDir = () => join(test.info().project.testDir, "..", ".e2e-outbox");

interface OutboxEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
}

/** Everything in one of its folders, the oldest first. */
async function readOutbox(dir: string) {
  const files = await readdir(dir).catch(() => [] as string[]);
  return Promise.all(
    files
      .filter((name) => name.endsWith(".json"))
      .sort()
      .map(async (name) => JSON.parse(await readFile(join(dir, name), "utf8"))),
  );
}

async function emailsTo(address: string, subject?: string): Promise<OutboxEmail[]> {
  return (await readOutbox(outboxDir())).filter(
    (e: OutboxEmail) => e.to === address && (subject === undefined || e.subject === subject),
  );
}

/** Waits for the newest email to `address` (with this subject, if given) and returns it. */
export async function latestEmailTo(address: string, subject?: string) {
  let found: OutboxEmail | undefined;
  await expect
    .poll(async () => {
      found = (await emailsTo(address, subject)).at(-1);
      return Boolean(found);
    })
    .toBe(true);
  return found as OutboxEmail;
}

export async function countEmailsTo(address: string, subject?: string) {
  return (await emailsTo(address, subject)).length;
}

/** What the site posted in Discord through a webhook (e2e/fake-services.cjs), the oldest first. */
export async function discordPosts(webhook: string) {
  const all: {
    webhook: string;
    message: { allowed_mentions: unknown; embeds: Record<string, unknown>[] };
  }[] = await readOutbox(join(outboxDir(), "discord"));
  return all.filter((sent) => sent.webhook === webhook).map((sent) => sent.message);
}

/** The last file the site gave to Vercel's storage, in base64. */
export async function latestKept() {
  const all: { pathname: string; headers: Record<string, string>; data: string }[] =
    await readOutbox(join(outboxDir(), "storage"));
  const last = all.at(-1);
  if (!last) throw new Error("nothing was kept");
  return last;
}

/** What the site would have sent to a browser as notifications (lib/push.ts), the oldest first. */
export async function pushesTo(endpoint: string) {
  const all: { endpoint: string; message: string }[] = await readOutbox(join(outboxDir(), "push"));
  return all
    .filter((sent) => sent.endpoint === endpoint)
    .map((sent) => JSON.parse(sent.message) as Record<string, string | number>);
}
