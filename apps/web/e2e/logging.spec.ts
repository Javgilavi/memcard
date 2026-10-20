import { expect, test } from "@playwright/test";
import { openGame, settle, signUp } from "./helpers";

test("sign up, find a game, log it with a rating and review, see it in the diary", async ({
  page,
}) => {
  const handle = await signUp(page);
  await openGame(page, "holow knight", "Hollow Knight");

  await page.getByRole("button", { name: "Save a play" }).click();
  const dialog = page.getByRole("dialog");
  // The rating is read from where the click lands, so let the sheet finish sliding in.
  await settle(page);
  await dialog.getByRole("button", { name: "4 blocks" }).click({ position: { x: 30, y: 18 } });
  await expect(dialog.getByRole("slider", { name: "Rating" })).toHaveAttribute(
    "aria-valuenow",
    "8",
  );
  await dialog.getByLabel("Review").fill("The Mantis Lords fight is perfect.");
  await dialog.getByLabel("Contains spoilers").check();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();

  // Lands on the save page.
  await expect(page).toHaveURL(/\/saves\//);
  await expect(page.getByRole("img", { name: "4 out of 5 blocks" })).toBeVisible();
  await expect(page.getByText("The Mantis Lords fight is perfect.")).toBeVisible();

  // Add a session to the play diary.
  await page.getByLabel("Hours played").fill("1.5");
  await page.getByLabel("Note").fill("Beat the Mantis Lords");
  await page.getByRole("button", { name: "Add session" }).click();
  await expect(page.getByText("Beat the Mantis Lords")).toBeVisible();
  await expect(page.getByText("1h 30m")).toBeVisible();

  // Diary and profile show it.
  await page.goto(`/u/${handle}/diary`);
  await expect(page.getByRole("link", { name: "Hollow Knight" })).toBeVisible();

  // Others see the spoiler warning on the game page, not the text.
  await page.context().clearCookies();
  await page.goto("/games/hollow-knight");
  // Review cards are list items; the page itself is also an <article>.
  const review = page.locator("li > article", { hasText: `Player ${handle}` });
  await expect(review.getByText("This review contains spoilers.")).toBeVisible();
  await review.getByRole("button", { name: "Show review" }).click();
  await expect(review.getByText("The Mantis Lords fight is perfect.")).toBeVisible();
});

test("signed-out visitors can browse but are asked to sign in to log", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "A diary for the games you play." }),
  ).toBeVisible();
  await page.goto("/search?q=zelda");
  await expect(page.getByRole("link", { name: /Breath of the Wild/ }).first()).toBeVisible();
  await page.goto("/games/final-fantasy-vii-remake");
  await expect(page.getByRole("link", { name: "Sign in to log this game" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Other editions" })).toBeVisible();
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings/);
});
