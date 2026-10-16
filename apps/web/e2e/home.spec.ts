import { expect, test } from "@playwright/test";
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
  await expect(page.getByRole("heading", { name: "Now playing" })).toBeVisible();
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
