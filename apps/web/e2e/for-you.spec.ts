import { expect, test } from "@playwright/test";
import { audit, logFinished, openGame, signUp } from "./helpers";

test("games picked for a player, to queue or wave away", async ({ page }) => {
  await signUp(page, "foryou");
  // Nothing to go by yet: popular games to start from.
  await page.goto("/games");
  await page.getByRole("link", { name: "For you" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "For you" })).toBeVisible();
  await expect(page.getByText("We don't know your taste yet")).toBeVisible();
  await expect(page.getByRole("region", { name: "Popular on memcard" })).toBeVisible();
  await audit(page);

  await openGame(page, "slay the", "Slay the Spire");
  await logFinished(page, 5);
  await page.goto("/");
  const home = page.getByRole("region", { name: "Picked for you" });
  await expect(home.getByText("Because you loved Slay the Spire").first()).toBeVisible();
  await expect(home.getByRole("link", { name: /^Slay the Spire/ })).toHaveCount(0);
  await home.getByRole("link", { name: "See all" }).click();

  const row = page.getByRole("region", { name: "Because you loved Slay the Spire" });
  await expect(row).toBeVisible();
  const queue = row.getByRole("button", { name: /^Queue/ });
  const wave = row.getByRole("button", { name: /^Not for me/ });
  /** Whose button it is: "Queue: Balatro". */
  const titleOf = async (button: typeof queue) =>
    ((await button.first().getAttribute("aria-label")) ?? "").replace(/^[^:]*: /, "");
  const wanted = await titleOf(queue);
  await queue.first().click();
  const queued = row.getByRole("button", { name: `Queued: ${wanted}` });
  await expect(queued).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Added to your queue")).toBeVisible();

  const unwanted = await titleOf(wave);
  await wave.first().click();
  await expect(page.getByText(`We won't suggest ${unwanted} again`)).toBeVisible();
  const undo = row.getByRole("button", { name: `Undo: ${unwanted}` });
  await expect(undo).toBeFocused();
  await audit(page);

  // Off to a game and back: the list is the same one, with what was answered.
  await row.locator('a[href^="/games/"]').last().click();
  await expect(page).toHaveURL(/\/games\//);
  await page.goBack();
  await expect(queued).toBeVisible();
  await expect(undo).toBeVisible();

  // The next list comes without them.
  await page.reload();
  await expect(queue.first()).toBeVisible();
  await expect(row.getByRole("link", { name: new RegExp(`^${wanted}`) })).toHaveCount(0);
  await expect(row.getByRole("link", { name: new RegExp(`^${unwanted}`) })).toHaveCount(0);
});

test("the game they're missing of a series they like", async ({ page }) => {
  await signUp(page, "foryou3");
  await openGame(page, "breath of the wild", "The Legend of Zelda: Breath of the Wild");
  await logFinished(page, 5);
  await page.goto("/for-you");
  const row = page.getByRole("region", { name: "Left to play in your series" });
  const missing = row.getByRole("listitem");
  await expect(missing).toHaveCount(1);
  await expect(missing.getByRole("link", { name: /^The Legend of Zelda: / })).toBeVisible();
  await expect(missing.getByText(/^1 of \d+ played$/)).toBeVisible();
  // Not again below, among the ones like it.
  const title = (
    await missing.getByRole("button", { name: /^Queue/ }).getAttribute("aria-label")
  )?.replace(/^[^:]*: /, "");
  await expect(page.getByRole("button", { name: `Queue: ${title}`, exact: true })).toHaveCount(1);
  await audit(page);
  await missing.getByRole("link", { name: "The Legend of Zelda", exact: true }).click();
  await expect(page).toHaveURL(/\/series\/the-legend-of-zelda$/);
});

test("changing their mind about a suggestion", async ({ page }) => {
  await signUp(page, "foryou2");
  await openGame(page, "stardew", "Stardew Valley");
  await logFinished(page, 5);
  await page.goto("/for-you");
  const row = page.getByRole("region", { name: "Because you loved Stardew Valley" });
  await row
    .getByRole("button", { name: /^Queue/ })
    .first()
    .click();
  await row.getByRole("button", { name: /^Queued/ }).click();
  await expect(row.getByRole("button", { name: /^Queued/ })).toHaveCount(0);
  await row
    .getByRole("button", { name: /^Not for me/ })
    .first()
    .click();
  await row.getByRole("button", { name: /^Undo/ }).click();
  await expect(row.getByRole("button", { name: /^Undo/ })).toHaveCount(0);
  const before = await row.getByRole("link").allInnerTexts();
  await page.reload();
  expect(await row.getByRole("link").allInnerTexts()).toEqual(before);
});

test("visitors sign in first, and don't see the tab", async ({ page }) => {
  await page.goto("/games");
  await expect(page.getByRole("navigation", { name: "Browse" })).toBeVisible();
  await expect(page.getByRole("link", { name: "For you" })).toHaveCount(0);
  await page.goto("/for-you");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Ffor-you$/);
});
