import { expect, test } from "@playwright/test";
import { audit, logFinished, openGame, signUp, verificationLink } from "./helpers";
import { countEmailsTo } from "./outbox";

const VERIFY = "Verify your memcard email";

test("a new account verifies its email before writing anything public", async ({ page }) => {
  const handle = await signUp(page, "verify", { verify: false });
  const email = `${handle}@example.test`;

  // The banner says what waits, and the sign-up email is in the outbox.
  const banner = page.getByRole("region", { name: "Check your inbox" });
  await expect(banner).toContainText(email);
  await audit(page);
  expect(await countEmailsTo(email, VERIFY)).toBe(1);

  // Logging and rating work; the review field explains why it waits.
  await openGame(page, "hades", "Hades");
  await page.getByRole("button", { name: "Save a play" }).click();
  await expect(page.getByRole("dialog")).toContainText("verify your email to write one");
  await page.keyboard.press("Escape");
  await logFinished(page, 4);

  // Resending works, then the hourly limit (three, the sign-up one included) says so kindly.
  const resend = banner.getByRole("button", { name: "Resend email" });
  await resend.click();
  await expect(page.getByRole("status").filter({ hasText: "Sent." })).toBeVisible();
  await expect.poll(() => countEmailsTo(email, VERIFY)).toBe(2);
  await resend.click();
  await expect.poll(() => countEmailsTo(email, VERIFY)).toBe(3);
  await resend.click();
  await expect(page.getByText("That's a lot in one hour.")).toBeVisible();

  // Following the link verifies the address: a thank-you page, and the banner is gone.
  await page.goto(await verificationLink(email));
  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible();
  await audit(page);
  await expect(page.getByRole("region", { name: "Check your inbox" })).toHaveCount(0);

  // Now reviews can be written.
  await openGame(page, "celeste", "Celeste");
  await logFinished(page, 5, "Tight and kind.");
  await expect(page.getByText("Tight and kind.")).toBeVisible();
});

test("a broken verification link explains what to do", async ({ page }) => {
  await page.goto("/api/auth/verify-email?token=not-a-token&callbackURL=%2Fverify-email");
  await expect(page.getByRole("heading", { name: "That link didn't work" })).toBeVisible();
  await audit(page);
});

test("the open resend route is closed, so it can't probe addresses", async ({ request }) => {
  const response = await request.post("/api/auth/send-verification-email", {
    data: { email: "someone@example.test" },
  });
  expect(response.status()).toBe(403);
});
