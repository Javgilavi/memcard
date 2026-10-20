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

async function emailsTo(address: string): Promise<OutboxEmail[]> {
  const dir = outboxDir();
  const files = await readdir(dir).catch(() => [] as string[]);
  const emails = await Promise.all(
    files.sort().map(async (f) => JSON.parse(await readFile(join(dir, f), "utf8"))),
  );
  return emails.filter((e: OutboxEmail) => e.to === address);
}

/** Waits for the newest email to `address` and returns it. */
export async function latestEmailTo(address: string) {
  let found: OutboxEmail | undefined;
  await expect
    .poll(async () => {
      found = (await emailsTo(address)).at(-1);
      return Boolean(found);
    })
    .toBe(true);
  return found as OutboxEmail;
}

export async function countEmailsTo(address: string) {
  return (await emailsTo(address)).length;
}
