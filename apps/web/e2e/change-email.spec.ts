import { expect, test } from "@playwright/test";
import { audit, signUp } from "./helpers";
import { countEmailsTo, latestEmailTo } from "./outbox";

const PASSWORD = "correct-horse-battery";
const SUBJECT = "Confirm your new memcard email";

test("change the account's email: password, link to the new address, sign in with it", async ({
  page,
}) => {
  const handle = await signUp(page, "mail");
  const [before, next] = [`${handle}@example.test`, `${handle}.new@example.test`];
  await page.goto("/settings/account#change-email");
  const form = page.locator("#change-email");
  await form.getByText("Change your email").click();
  await expect(form.getByText(`Your address now is ${before}.`)).toBeVisible();
  await form.getByLabel("New email").fill(next);
  await form.getByLabel("Your password").fill("not-my-password");
  await form.getByRole("button", { name: "Send me a link" }).click();
  await expect(form.getByText("That password isn't right.")).toBeVisible();
  expect(await countEmailsTo(next)).toBe(0);

  await expect(form.getByLabel("New email")).toHaveValue(next); // Only the password is typed again.
  await form.getByLabel("Your password").fill(PASSWORD);
  await form.getByRole("button", { name: "Send me a link" }).click();
  await expect(form.getByRole("status")).toContainText("Check the new address");
  await audit(page);

  const email = await latestEmailTo(next, SUBJECT);
  const link = email.text.split("\n").find((line) => line.includes("/confirm-email/")) as string;
  // Opening the link changes nothing, as when a mail scanner does.
  await page.goto(link);
  await expect(page.getByText(`Your memcard account will use ${next}`)).toBeVisible();
  await audit(page);
  await page.getByRole("button", { name: "Yes, use this address" }).dblclick();
  await expect(page.getByRole("heading", { name: "Email changed" })).toBeVisible();
  await latestEmailTo(before, "Your memcard email was changed");
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "That link didn't work" })).toBeVisible();
  await page.goto("/settings/account");
  await expect(page.locator("#change-email")).toContainText(next);

  await page.context().clearCookies();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(next);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator('a[href="/log"]:visible').first()).toBeVisible();
});

test("someone who mistyped their address can fix it from the banner", async ({ page }) => {
  const handle = await signUp(page, "typo", { verify: false });
  await page.getByRole("link", { name: "Wrong address? Change it" }).click();
  const form = page.locator("#change-email");
  const next = `${handle}.right@example.test`;
  await form.getByLabel("New email").fill(next);
  await form.getByLabel("Your password").fill(PASSWORD);
  await form.getByRole("button", { name: "Send me a link" }).click();
  const email = await latestEmailTo(next, SUBJECT);
  await page.goto(email.text.split("\n").find((l) => l.includes("/confirm-email/")) as string);
  await page.getByRole("button", { name: "Yes, use this address" }).click();
  await expect(page.getByRole("heading", { name: "Email changed" })).toBeVisible();
  // Verified too: the banner is gone, and the mistyped address hears nothing.
  await expect(page.getByText("Check your inbox")).toHaveCount(0);
  expect(await countEmailsTo(`${handle}@example.test`, "Your memcard email was changed")).toBe(0);
});

test("a change that was waiting dies when the password changes", async ({ page }) => {
  const handle = await signUp(page, "moved");
  const next = `${handle}.new@example.test`;
  await page.goto("/settings/account#change-email");
  const form = page.locator("#change-email");
  await form.getByText("Change your email").click();
  await form.getByLabel("New email").fill(next);
  await form.getByLabel("Your password").fill(PASSWORD);
  await form.getByRole("button", { name: "Send me a link" }).click();
  const email = await latestEmailTo(next, SUBJECT);

  const change = page.locator("form", {
    has: page.getByRole("button", { name: "Change password" }),
  });
  await page.getByText("Change your password", { exact: true }).click();
  await change.getByLabel("Current password").fill(PASSWORD);
  await change.getByLabel("New password", { exact: true }).fill("another-horse-battery");
  await change.getByLabel("New password again").fill("another-horse-battery");
  await change.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText(/Password changed/)).toBeVisible();

  await page.goto(email.text.split("\n").find((l) => l.includes("/confirm-email/")) as string);
  await expect(page.getByRole("heading", { name: "That link didn't work" })).toBeVisible();
});

test("passwords can't be tried against the open route, which has no limit per account", async ({
  page,
}) => {
  await signUp(page, "guess");
  const answer = await page.request.post("/api/auth/verify-password", {
    data: { password: PASSWORD },
  });
  expect(answer.status()).toBe(403);
});
