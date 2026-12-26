import { expect, type Page, test } from "@playwright/test";
import { ownOnSteam } from "./database";
import { audit, signUp } from "./helpers";

/** The game on top of the pile. */
const top = (page: Page, title: string) => page.getByRole("heading", { level: 2, name: title });

/** Taps a whole block. */
const tap = (page: Page, blocks: number) =>
  page
    .getByTestId("rating-input")
    .locator(`[data-block="${blocks}"]`)
    .click({ position: { x: 36, y: 20 } });

test("the games from Steam are rated one after another", async ({ page }) => {
  const handle = await signUp(page, "rate");
  await ownOnSteam(handle, {
    hades: 6000,
    celeste: 900,
    "hollow-knight": 600,
    "stardew-valley": 300,
    // Barely started: nothing to say about it yet.
    "portal-2": 15,
  });

  await page.goto("/for-you");
  await expect(page.getByText("4 games you've played have no rating")).toBeVisible();
  await page.getByRole("link", { name: "Rate them" }).click();
  await expect(page).toHaveURL(/\/rate$/);

  // The longest played first. A tap saves and brings the next one.
  await expect(top(page, "Hades")).toBeVisible();
  await expect(page.getByText("100h played")).toBeVisible();
  await expect(page.getByText("1 of 4")).toBeVisible();
  await audit(page);
  await tap(page, 5);
  await expect(top(page, "Celeste")).toBeVisible();
  await expect(page.getByText("2 of 4")).toBeVisible();

  // With the keyboard: arrows change it by half a block, Enter saves it.
  await page.getByRole("slider", { name: "Rating" }).focus();
  for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(top(page, "Hollow Knight")).toBeVisible();

  // Back to change one, and on again.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(top(page, "Celeste")).toBeVisible();
  await expect(page.getByRole("slider", { name: "Rating" })).toHaveAttribute("aria-valuenow", "7");
  await tap(page, 4);
  await expect(top(page, "Hollow Knight")).toBeVisible();
  await tap(page, 3);
  await expect(top(page, "Stardew Valley")).toBeVisible();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByText("3 games rated")).toBeVisible();
  await audit(page);

  // Away and back: the pile is where it was, not at its start again.
  await page.getByRole("link", { name: "See your suggestions" }).click();
  await expect(page).toHaveURL(/\/for-you$/);
  await expect(page.getByRole("heading", { level: 1, name: "For you" })).toBeVisible();
  // What was skipped isn't asked for either.
  await expect(page.getByRole("link", { name: "Rate it" })).toHaveCount(0);
  await page.goBack();
  await expect(page.getByText("3 games rated")).toBeVisible();

  // Rated for good, and the skipped one waits for another day.
  await page.goto("/rate");
  await expect(page.getByText("Nothing left to rate")).toBeVisible();
  await page.context().clearCookies({ name: "memcard-rate-skips" });
  await page.goto("/settings/connections");
  await expect(page.getByText("One game you've played has no rating")).toBeVisible();
  await page.goto(`/u/${handle}/stats`);
  await page.getByRole("link", { name: "Rate it" }).click();
  await expect(top(page, "Stardew Valley")).toBeVisible();

  // In the diary, but not as if they'd been played today.
  await page.goto(`/u/${handle}/diary`);
  await expect(page.getByRole("heading", { level: 3 })).toHaveText(["No date"]);
  await expect(page.locator("main").getByRole("link", { name: "Hades" })).toBeVisible();
  await page.goto("/games/celeste");
  await expect(page.getByRole("img", { name: "4 out of 5 blocks" }).first()).toBeVisible();
  // Its status is what it was.
  await expect(page.getByRole("button", { name: "Paused", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a rating that couldn't be saved says so", async ({ page, context }) => {
  const handle = await signUp(page, "rateoff");
  await ownOnSteam(handle, { hades: 6000, celeste: 900 });
  await page.goto("/rate");
  await expect(top(page, "Hades")).toBeVisible();
  await context.setOffline(true);
  await tap(page, 5);
  await expect(top(page, "Celeste")).toBeVisible();
  await expect(page.getByText("Hades wasn't saved.")).toBeVisible();
  await context.setOffline(false);
  // It's still waiting to be rated.
  await page.goto("/rate");
  await expect(top(page, "Hades")).toBeVisible();
});

test("visitors sign in first, and a player with nothing to rate is told so", async ({ page }) => {
  await page.goto("/rate");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Frate$/);
  await signUp(page, "ratenone");
  // Nobody has everything rated who hasn't said what they've played.
  await page.goto("/rate");
  await expect(page.getByText("First tap the games you've played")).toBeVisible();
  await expect(page.getByText("Every game you've played has a rating.")).toHaveCount(0);
  await page.goto("/for-you");
  await expect(page.getByRole("heading", { level: 1, name: "For you" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Rate them" })).toHaveCount(0);
});
