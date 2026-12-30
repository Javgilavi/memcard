import { expect, test } from "@playwright/test";
import { rateGames } from "./database";
import { audit, openGame, signUp } from "./helpers";

test("visitors get a front page worth joining, described for search engines", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("memcard — a diary for the games you play");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    /what players are logging this week/,
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "A diary for the games you play." }),
  ).toBeVisible();

  // This week's games (or all-time ones in a quiet week), each a link to its page.
  const popular = page.locator("section", {
    has: page.getByRole("heading", { name: /^Popular (this week|on memcard)$/ }),
  });
  await expect(popular.locator('a[href^="/games/"]').first()).toBeVisible();

  // The pitch ends the page with a way in.
  const pitch = page.getByRole("region", { name: "Every game you played, on one card" });
  await expect(pitch.getByRole("link", { name: "Create your free card" })).toHaveAttribute(
    "href",
    "/sign-up",
  );
  await expect(pitch.getByRole("link", { name: "I already have one" })).toHaveAttribute(
    "href",
    "/sign-in",
  );
  await audit(page);
});

test("signed-in players keep their home, with the popular row and new reviews masked for spoilers", async ({
  page,
}) => {
  const handle = await signUp(page, "home");
  await openGame(page, "celeste", "Celeste");
  await page.getByRole("button", { name: "Save a play" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Review").fill("Madeline makes peace with her other self.");
  await dialog.getByLabel("Contains spoilers").check();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/saves\//);

  await page.goto("/");
  await expect(page.getByRole("region", { name: "First steps" })).toBeVisible();
  await expect(page.getByRole("region", { name: /every game you played/i })).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: /^Popular (this week|on memcard)$/ }),
  ).toBeVisible();

  const reviews = page.locator("section", {
    has: page.getByRole("heading", { name: "New reviews" }),
  });
  const mine = reviews.locator("article", { hasText: `Player ${handle}` });
  await expect(mine.getByText("This review contains spoilers.")).toBeVisible();
  await expect(mine.getByText("Madeline makes peace")).toHaveCount(0);
  await mine.getByRole("button", { name: "Show review" }).click();
  await expect(mine.getByText("Madeline makes peace with her other self.")).toBeVisible();
  await audit(page);
});

test("a game finished on this day of another year is remembered, until it's closed", async ({
  page,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const day = today.slice(5);
  test.skip(["01-01", "12-31", "02-29"].includes(day), "no memories on this day");
  const handle = await signUp(page, "memory");
  await rateGames(handle, { celeste: 9 }, `${Number(today.slice(0, 4)) - 3}-${day}`);
  await page.goto("/");
  const memory = page.getByRole("region", { name: "3 years ago today" });
  await expect(memory).toContainText("You finished Celeste and gave it 4.5 of 5.");
  await audit(page);
  await memory.getByRole("link", { name: "Look back" }).click();
  await expect(page).toHaveURL(/\/saves\//);
  await page.goBack();
  await memory.getByRole("button", { name: "Hide this memory" }).click();
  await expect(memory).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeAttached();
  await expect(memory).toHaveCount(0);
});
