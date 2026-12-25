import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { logFinished, openGame, signUp } from "./helpers";
import { countEmailsTo } from "./outbox";

test("download your data, then delete the account for good", async ({ page }) => {
  const handle = await signUp(page, "leaving");
  await openGame(page, "hades", "Hades");
  await logFinished(page, 4, `Kept for the export, ${handle}.`);

  await page.goto("/settings/account");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download my data" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(
    new RegExp(`^memcard-${handle}-\\d{4}-\\d{2}-\\d{2}\\.json$`),
  );
  const data = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(data).toMatchObject({ format: "memcard-export", profile: { handle } });
  expect(data.saves[0]).toMatchObject({
    game: { title: "Hades" },
    rating: 4,
    review: { body: `Kept for the export, ${handle}.` },
  });
  expect(JSON.stringify(data)).not.toContain("scrypt");

  await page.getByText("Delete my account", { exact: true }).click();
  const remove = page.getByRole("button", { name: "Delete my account for good" });
  const form = page.locator("form", { has: remove });
  // A slip of the handle, then a wrong password: both stop it.
  await page.getByLabel(/Type your handle/).fill("someone_else");
  await form.getByLabel("Your password").fill("correct-horse-battery");
  await remove.click();
  await expect(page.getByText(`That isn't your handle. Type ${handle} to confirm.`)).toBeVisible();
  await page.getByLabel(/Type your handle/).fill(`@${handle}`);
  await form.getByLabel("Your password").fill("not-my-password");
  await remove.click();
  await expect(page.getByText("That password isn't right.")).toBeVisible();

  // A forgotten password isn't a dead end: Settings emails a reset link.
  await page.getByRole("button", { name: /Forgot your password\?/ }).click();
  await expect(page.getByText(/Sent\. Check your email/)).toBeVisible();
  await expect
    .poll(() => countEmailsTo(`${handle}@example.test`, "Reset your memcard password"))
    .toBe(1);

  await form.getByLabel("Your password").fill("correct-horse-battery");
  await remove.click();
  await expect(page.getByRole("heading", { name: "Your account is deleted" })).toBeVisible();
  // Signed out: Settings now asks to sign in.
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/sign-in/);

  // Gone: the profile, the export, and signing in.
  expect((await page.request.get(`/u/${handle}`)).status()).toBe(404);
  expect((await page.request.get("/settings/export")).status()).toBe(401);
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Wrong email or password.")).toBeVisible();
});

test("the account can't be deleted around Settings' checks", async ({ page }) => {
  const handle = await signUp(page, "staying");
  // Better Auth's own route would skip the handle and the password limit, so it's closed. The
  // Origin header makes it a request Better Auth itself would accept, so the 403 is ours.
  const response = await page.request.post("/api/auth/delete-user", {
    data: {},
    headers: { origin: new URL(page.url()).origin },
  });
  expect(response.status()).toBe(403);
  expect(await response.json()).toMatchObject({ message: "Delete your account in Settings." });
  expect((await page.request.get(`/u/${handle}`)).status()).toBe(200);
});
