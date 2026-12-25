import { expect, test } from "@playwright/test";
import { audit, signUp } from "./helpers";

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
  await page.goto("/settings/account");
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

test("Settings is four short pages, and old links to its parts still find them", async ({
  page,
}) => {
  test.slow(); // Four pages, each audited.
  await signUp(page, "menu");
  await page.goto("/settings");
  const tabs = page.getByRole("navigation", { name: "Settings", exact: true });
  for (const [tab, path, heading] of [
    ["Connections", "/settings/connections", "Connected accounts"],
    ["Notifications", "/settings/notifications", "Weekly email"],
    ["Account", "/settings/account", "Your data"],
    ["Profile", "/settings", "Slots"],
  ] as const) {
    await tabs.getByRole("link", { name: tab }).click();
    await expect(page.getByRole("heading", { level: 2, name: heading })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(tabs.getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
    await audit(page);
  }
  // It was one page, with an anchor for each part: emails and bookmarks still say so.
  for (const [part, now] of [
    ["connections", "connections"],
    ["email", "notifications"],
    ["change-email", "account"],
    ["data", "account"],
  ]) {
    await page.goto(`/settings#${part}`);
    await expect(page).toHaveURL(new RegExp(`/settings/${now}#${part}$`));
    await expect(page.locator(`#${part}`)).toBeInViewport();
  }
  await page.getByRole("link", { name: "View your profile" }).click();
  await expect(page).toHaveURL(/\/u\/menu_/);

  await page.context().clearCookies();
  await page.goto("/settings/notifications");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings%2Fnotifications/);
});
