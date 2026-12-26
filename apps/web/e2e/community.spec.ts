import { expect, test } from "@playwright/test";
import { startDiscussions } from "./database";
import { audit, signUp } from "./helpers";

test("a discussion shows its game as the same memory card as everywhere else", async ({ page }) => {
  await signUp(page, "talk");
  await page.goto("/community/new");
  await page.getByLabel("Choose a game").fill("Hades");
  await page
    .getByRole("list", { name: "Choose a game" })
    .getByRole("button", { name: "Hades" })
    .first()
    .click();
  await page.getByLabel("Title", { exact: true }).fill("Is the final boss too easy on heat 0?");
  await page
    .getByLabel("Your post")
    .fill("I beat it on my first try and felt it could push harder.");
  await page.getByRole("button", { name: /Publish discussion/ }).click();
  await expect(page).toHaveURL(/\/community\/[0-9a-f-]{36}$/);

  // The game card (genre frame, title and year) rather than a bare cover in a frame of its own.
  const card = page.locator(".community-detail-hero-cover .game-card");
  await expect(card).toBeVisible();
  await expect(card.getByRole("link", { name: "Hades" })).toHaveAttribute("href", "/games/hades");
  await expect(page.getByText("On this card")).toHaveCount(1);
  await audit(page);

  await page.goto("/community");
  await expect(page.locator(".community-thread-cover .game-card").first()).toBeVisible();
  await audit(page);
});

test("every kind of discussion can be read, in both themes", async ({ page }) => {
  const handle = await signUp(page, "kinds");
  await startDiscussions(handle, ["debate", "question", "guide", "discovery"]);
  await page.goto("/community");
  for (const kind of ["Debate", "Question", "Guide", "Discovery"]) {
    await expect(page.locator(".community-kind", { hasText: kind }).first()).toBeVisible();
  }
  await audit(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await audit(page);
});
