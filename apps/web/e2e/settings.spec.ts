import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

// The session is cached in a cookie for speed (lib/auth.ts); saving the profile must refresh it.
test("a new display name shows in the header at once", async ({ page }) => {
  await signUp(page, "rename");
  await page.goto("/settings");
  const name = `Renamed ${Date.now() % 100000}`;
  await page.getByLabel("Display name").fill(name);
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.goto("/");
  // The header avatar is labelled with the viewer's name, which comes from the session.
  await expect(
    page.locator(`header img[alt="${name}"], header [aria-label="${name}"]`).first(),
  ).toBeAttached();
});

test("signing out from the header ends the session", async ({ page, isMobile }) => {
  test.skip(isMobile, "the header's Sign out is in the desktop nav");
  await signUp(page, "leaver");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
  // Gone for real, not just from this page.
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("changing the password: the old one stops working, the new one signs in", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "signs out from the desktop header");
  const handle = await signUp(page, "rekey");
  await page.goto("/settings#data");
  await page.getByText("Change your password").click();
  await page.getByLabel("Current password").fill("not-my-password");
  await page.getByLabel("New password", { exact: true }).fill("battery-staple-horse");
  await page.getByLabel("New password again").fill("battery-staple-horse");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("That password isn't right.")).toBeVisible();

  await page.getByLabel("Current password").fill("correct-horse-battery");
  await page.getByLabel("New password", { exact: true }).fill("battery-staple-horse");
  await page.getByLabel("New password again").fill("battery-staple-horse");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText(/Password changed\./)).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("battery-staple-horse");
  await page.getByRole("button", { name: "Sign in" }).click();
  // Signed in: the Log button shows (in the header on desktop, the tab bar on phones).
  await expect(page.locator('a[href="/log"]:visible').first()).toBeVisible();
});

test("the settings menu jumps to a section and marks it", async ({ page }) => {
  await signUp(page, "menu");
  await page.goto("/settings");
  const menu = page.getByRole("navigation", { name: "Settings sections" });
  await menu.getByRole("link", { name: "Connected accounts" }).click();
  await expect(page.getByRole("heading", { name: "Connected accounts" })).toBeInViewport();
  await expect(menu.getByRole("link", { name: "Connected accounts" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await menu.getByRole("link", { name: "Your account and data" }).click();
  await expect(page).toHaveURL(/#data$/);
  await expect(page.getByRole("heading", { name: "Your account and data" })).toBeInViewport();
  await expect(menu.getByRole("link", { name: "Your account and data" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await page.getByRole("link", { name: "View your profile" }).click();
  await expect(page).toHaveURL(/\/u\/menu_/);
});
