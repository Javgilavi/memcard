import { expect, test } from "@playwright/test";
import { audit, logFinished, openGame, runDailyEmails, signUp } from "./helpers";
import { latestEmailTo } from "./outbox";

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

  await openGame(page, "hades", "Hades");
  await logFinished(page, 5, "One more run.");
  await page.goto(`/u/${handle}/goals/${new Date().getUTCFullYear()}`);
  await page.getByRole("button", { name: "One a month" }).click();
  await expect(page.getByText(/^1 of \d+ games finished\.$/)).toBeVisible();
  // Off until the player turns it on.
  await page.goto("/settings/notifications#email");
  const section = page.locator("section#email");
  await expect(section.getByRole("status")).toHaveText("The weekly email is off.");
  await audit(page);
  await section.getByRole("button", { name: "Send me the weekly email" }).click();
  await expect(section.getByRole("status")).toHaveText("The weekly email is on.");

  // Only the scheduler (with the secret) may run it.
  expect((await request.get("/api/cron/digest")).status()).toBe(401);
  expect((await runDailyEmails(request, "wrong")).status()).toBe(401);
  expect((await runDailyEmails(request)).ok()).toBe(true);

  // Another test's run may have been the one to take it, and still be at it.
  const subject = async () => (await latestEmailTo(`${handle}@example.test`)).subject;
  await expect.poll(subject).toBe("Your week on memcard");
  const email = await latestEmailTo(`${handle}@example.test`);
  expect(email.text).toContain(`Player ${authorHandle} reviewed Stardew Valley (4 of 5)`);
  expect(email.html).toContain("Stardew Valley");
  // Their own week too, and games to play next.
  expect(email.text).toContain("Your games\n- You finished Hades\n- 1 of 12 games finished in");
  expect(email.text).toMatch(/To play next\n- .+ \(.*Hades\): http\S+\/games\/\S+\n/);
  expect(email.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");

  // A second run the same week sends nothing more.
  expect((await runDailyEmails(request)).ok()).toBe(true);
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
