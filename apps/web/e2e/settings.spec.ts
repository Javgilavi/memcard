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
