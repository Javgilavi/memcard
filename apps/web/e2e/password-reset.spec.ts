import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";
import { countEmailsTo, latestEmailTo } from "./outbox";

// Sign-up sends a verification email too; these tests count resets only.
const RESET = "Reset your memcard password";

test("a forgotten password is reset through the emailed link", async ({ page, context }) => {
  const handle = await signUp(page, "reset");
  const email = `${handle}@example.test`;
  await context.clearCookies();

  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  // Sign-in has an Email field too: wait for the new page before typing.
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByRole("status")).toContainText("a link is on its way");

  const first = await latestEmailTo(email, RESET);
  expect(first.subject).toBe("Reset your memcard password");
  const olderLink = first.text.match(/https?:\/\/\S+/)?.[0];
  expect(olderLink).toContain("/api/auth/reset-password/");

  // Ask again; the newest link is the one used.
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByRole("status")).toContainText("a link is on its way");
  await expect.poll(() => countEmailsTo(email, RESET)).toBe(2);
  const link = (await latestEmailTo(email, RESET)).text.match(/https?:\/\/\S+/)?.[0];
  expect(link).not.toBe(olderLink);

  const landing = await page.goto(link!);
  await expect(page).toHaveURL(/\/reset-password\?token=/);
  expect(landing?.headers()["referrer-policy"]).toBe("no-referrer");
  await page.getByLabel("New password").fill("a-brand-new-password");
  await page.getByRole("button", { name: "Save the new password" }).click();
  await expect(page.getByRole("status")).toHaveText("Password changed. Sign in with the new one.");

  // The old password no longer works; the new one does.
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Wrong email or password.")).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill("a-brand-new-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  // Signed in: the Log button shows (in the header on desktop, the tab bar on phones).
  await expect(page.locator('a[href="/log"]:visible').first()).toBeVisible();

  // The link works once, and the older one stopped working too.
  await context.clearCookies();
  for (const used of [link, olderLink]) {
    await page.goto(used!);
    await expect(page.getByText("That link has expired or was already used.")).toBeVisible();
  }
});

test("asking for an unknown email says the same and sends nothing", async ({ page }) => {
  const email = `nobody_${Date.now()}@example.test`;
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByRole("status")).toContainText("a link is on its way");
  expect(await countEmailsTo(email, RESET)).toBe(0);
});

test("an account gets at most three reset emails an hour", async ({ page, context }) => {
  const handle = await signUp(page, "flood");
  const email = `${handle}@example.test`;
  await context.clearCookies();
  for (let i = 0; i < 4; i++) {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send the link" }).click();
    // Every request gets the same answer, sent or not.
    await expect(page.getByRole("status")).toContainText("a link is on its way");
  }
  await expect.poll(() => countEmailsTo(email, RESET)).toBe(3);
  // Still three a moment later: the fourth was never sent.
  await page.waitForTimeout(1000);
  expect(await countEmailsTo(email, RESET)).toBe(3);
});
