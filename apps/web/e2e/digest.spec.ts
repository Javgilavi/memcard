import { expect, test } from "@playwright/test";
import { audit, logFinished, openGame, signUp } from "./helpers";
import { latestEmailTo } from "./outbox";

const runCron = (
  request: import("@playwright/test").APIRequestContext,
  secret = "e2e-cron-secret",
) => request.get("/api/cron/digest", { headers: { authorization: `Bearer ${secret}` } });

test("the weekly email: opt in, receive the week, unsubscribe in one click", async ({
  browser,
  page,
  request,
}) => {
  const authorContext = await browser.newContext();
  const author = await authorContext.newPage();
  const authorHandle = await signUp(author, "digauthor");
  await openGame(author, "stardew", "Stardew Valley");
  await logFinished(author, 4, "Parsnips forever.");
  await authorContext.close();

  const handle = await signUp(page, "digest");
  await page.goto(`/u/${authorHandle}`);
  await page.getByRole("button", { name: "Follow" }).click();
  await expect(page.getByText(/You're following/)).toBeVisible();

  // Off until the player turns it on.
  await page.goto("/settings#email");
  const section = page.locator("section#email");
  await expect(section.getByRole("status")).toHaveText("The weekly email is off.");
  await audit(page);
  await section.getByRole("button", { name: "Send me the weekly email" }).click();
  await expect(section.getByRole("status")).toHaveText("The weekly email is on.");

  // Only the scheduler (with the secret) may run it.
  expect((await request.get("/api/cron/digest")).status()).toBe(401);
  expect((await runCron(request, "wrong")).status()).toBe(401);
  expect((await runCron(request)).ok()).toBe(true);

  const email = await latestEmailTo(`${handle}@example.test`);
  expect(email.subject).toBe("Your week on memcard");
  expect(email.text).toContain(`Player ${authorHandle} reviewed Stardew Valley (4 of 5)`);
  expect(email.html).toContain("Stardew Valley");
  expect(email.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");

  // A second run the same week sends nothing more.
  expect((await runCron(request)).ok()).toBe(true);
  expect((await latestEmailTo(`${handle}@example.test`)).text).toBe(email.text);

  // The link in the email works without signing in.
  const link = email.text.match(/Unsubscribe: (\S+)/)?.[1];
  expect(link).toBeTruthy();
  const strangerContext = await browser.newContext();
  const stranger = await strangerContext.newPage();
  await stranger.goto(new URL(link as string).pathname);
  // Opening it changes nothing (mail scanners open every link); the button does.
  await expect(stranger.getByRole("heading", { name: "Stop the weekly email?" })).toBeVisible();
  await audit(stranger);
  await page.reload();
  await expect(section.getByRole("status")).toHaveText("The weekly email is on.");
  await stranger.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(stranger.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();
  await page.reload();
  await expect(section.getByRole("status")).toHaveText("The weekly email is off.");

  // Changed their mind.
  await stranger.getByRole("button", { name: "Turn it back on" }).click();
  await expect(
    stranger.getByRole("heading", { name: "The weekly email is back on" }),
  ).toBeVisible();
  await page.reload();
  await expect(section.getByRole("status")).toHaveText("The weekly email is on.");

  // Mail apps' own unsubscribe button posts to the List-Unsubscribe address.
  const oneClick = email.headers?.["List-Unsubscribe"]?.slice(1, -1) as string;
  expect((await request.post(new URL(oneClick).pathname)).ok()).toBe(true);
  await page.reload();
  await expect(section.getByRole("status")).toHaveText("The weekly email is off.");

  // A made-up link changes nothing.
  await stranger.goto("/unsubscribe/not-a-token");
  await expect(stranger.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();
  await strangerContext.close();
});
