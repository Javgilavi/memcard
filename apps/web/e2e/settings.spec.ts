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
