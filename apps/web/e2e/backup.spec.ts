import { gunzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { logFinished, openGame, signUp } from "./helpers";
import { latestKept } from "./outbox";

test("every day a copy of what players made goes where only the project can read it", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "nothing on a screen");
  const handle = await signUp(page, "copied");
  await openGame(page, "hades", "Hades");
  await logFinished(page, 4, `Worth a copy, says ${handle}.`);

  const answer = await page.request.get("/api/cron/backup", {
    headers: { authorization: "Bearer e2e-cron-secret" },
  });
  expect(answer.status()).toBe(200);
  expect(await answer.json()).toMatchObject({ days: 30 });

  const kept = await latestKept();
  expect(kept.pathname).toMatch(/^backups\/memcard-\d{4}-\d\d-\d\d\.sql\.gz$/);
  expect(kept.headers).toMatchObject({ "x-vercel-blob-access": "private", "x-ttl-days": "30" });
  const copy = gunzipSync(Buffer.from(kept.data, "base64")).toString();
  expect(copy).toContain(`\t${handle}\t`);
  expect(copy).toContain(`Worth a copy, says ${handle}.`);
});
