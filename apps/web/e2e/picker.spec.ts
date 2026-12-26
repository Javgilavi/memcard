import { expect, test } from "@playwright/test";
import { audit, openGame, signUp } from "./helpers";

test("the picker offers queued games one at a time, then starts one", async ({ page }) => {
  await signUp(page, "picker");
  await page.goto("/next");
  await expect(page.getByText("Your queue is empty")).toBeVisible();

  for (const [query, title] of [
    ["hades", "Hades"],
    ["celeste", "Celeste"],
  ] as const) {
    await openGame(page, query, title);
    const queued = page.getByRole("button", { name: "Queued", exact: true });
    const added = page.getByText("Added to your queue");
    // What it said about the game before stays on screen for a moment.
    await expect(added).toHaveCount(0);
    await queued.click();
    await expect(added).toBeVisible();
    await expect(queued).toHaveAttribute("aria-pressed", "true");
  }

  await page.goto("/");
  await page
    .getByRole("link", { name: /What should I play next\?/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "What should I play next?" })).toBeVisible();
  const picked = page.locator("#picked-title");
  const first = (await picked.textContent())?.trim();
  expect(["Hades", "Celeste"]).toContain(first);
  await expect(page.getByText("One of 2 that fit.")).toBeVisible();
  await audit(page);

  // Another one: the other game, and then nothing more to reroll.
  await page.getByRole("link", { name: "Another one" }).click();
  await expect(picked).not.toHaveText(first ?? "");
  await expect(page.getByText("The last one that fits.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Another one" })).toHaveCount(0);
  const second = (await picked.textContent())?.trim();

  await page.getByRole("button", { name: "Play it" }).click();
  await expect(page).toHaveURL(/\/games\//);
  await expect(page.getByRole("button", { name: "Playing", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(second ?? "");
});

test("a mood with nothing in the queue says so", async ({ page }) => {
  await signUp(page, "moody");
  await openGame(page, "hades", "Hades");
  await page.getByRole("button", { name: "Queued", exact: true }).click();
  await expect(page.getByText("Added to your queue")).toBeVisible();
  await page.goto("/next?mood=friends");
  await expect(page.getByText("Nothing in your queue for that mood")).toBeVisible();
  // "Anything" leaves the mood and finds Hades.
  await page.getByRole("main").getByRole("link", { name: "Anything" }).last().click();
  await expect(page.locator("#picked-title")).toHaveText("Hades");
});
