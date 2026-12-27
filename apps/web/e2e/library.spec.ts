import { expect, test } from "@playwright/test";
import { rateGames } from "./database";
import { audit, logFinished, openGame, signUp } from "./helpers";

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

test("empty slots offer the games rated highest, and visitors see those", async ({
  page,
  browser,
}) => {
  const handle = await signUp(page, "pins");
  await page.goto(`/u/${handle}`);
  await expect(page.getByText("No slots picked yet.")).toBeVisible();
  await rateGames(handle, { hades: 10, "portal-2": 9, celeste: 5 });

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/u/${handle}`);
  await expect(visitor.getByRole("heading", { name: "Rated highest" })).toBeVisible();
  await expect(visitor.getByRole("img", { name: "Hades" }).first()).toBeVisible();
  await expect(visitor.getByRole("heading", { name: "Slots" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByText("You rated them highest: Hades, Portal 2.")).toBeVisible();
  await audit(page);
  await page.getByRole("button", { name: "Put them there" }).click();
  await expect(page.getByText("You rated them highest", { exact: false })).toHaveCount(0);
  const slots = page.getByRole("main").locator("ol").first().getByRole("listitem");
  await expect(slots).toHaveCount(4);
  await expect(slots.first().getByRole("img", { name: "Hades" })).toBeVisible();

  await visitor.reload();
  await expect(visitor.getByRole("heading", { name: "Slots" })).toBeVisible();
  await visitor.context().close();
});
