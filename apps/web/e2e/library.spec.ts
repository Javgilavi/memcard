import { expect, test } from "@playwright/test";
import { logFinished, openGame, signUp } from "./helpers";

test("queue a game with one tap and pin it to a profile slot", async ({ page }) => {
  const handle = await signUp(page);
  await openGame(page, "outer wilds", "Outer Wilds");

  await page.getByRole("button", { name: "Queued", exact: true }).click();
  await expect(page.getByText("Added to your queue")).toBeVisible();
  await expect(page.getByRole("button", { name: "Queued", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.goto(`/u/${handle}/queue`);
  await expect(page.getByRole("link", { name: /^Outer Wilds/ })).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("combobox").nth(1).fill("outer");
  await page.getByRole("option", { name: /Outer Wilds/ }).click();
  await page.getByRole("button", { name: "Save slots" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.goto(`/u/${handle}`);
  await expect(page.getByRole("img", { name: "Outer Wilds" })).toBeVisible();
});

test("pick a pixel avatar and see it in the header", async ({ page }) => {
  const handle = await signUp(page);
  await page.goto("/settings");
  // Everyone starts with one of them.
  const presets = page.getByRole("group", { name: "Pixel avatars" });
  await expect(presets.getByRole("button", { pressed: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Frog" }).click();
  await expect(page.getByText("Picture updated")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Frog" })).toHaveAttribute("aria-pressed", "true");
  await page.goto(`/u/${handle}`);
  // The name stands next to the picture, which has none of its own.
  const avatar = page.getByRole("main").locator('img[src*="/avatars/"]').first();
  await expect(avatar).toHaveAttribute("src", /\/avatars\/frog\.svg/);
  await expect
    .poll(() => avatar.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
});

test("stats reflect what was logged", async ({ page }) => {
  const handle = await signUp(page);
  await openGame(page, "celeste", "Celeste");
  await logFinished(page, 5);
  await page.goto(`/u/${handle}/stats`);
  await expect(page.getByRole("figure", { name: "Games played per year" })).toBeVisible();
  await expect(page.getByRole("figure", { name: "Top genres" })).toContainText("Platform");
});
