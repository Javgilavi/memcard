import { expect, type Page, test } from "@playwright/test";

function uniqueHandle() {
  return `e2e_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`.slice(0, 20);
}

async function signUp(page: Page) {
  const handle = uniqueHandle();
  await page.goto("/sign-up");
  await page.getByLabel("Display name").fill(`Player ${handle}`);
  await page.getByLabel("Handle").fill(handle);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("link", { name: "Diary" })).toBeVisible();
  return handle;
}

async function openGame(page: Page, query: string, title: string) {
  const search = page.getByRole("combobox", { name: "Search games" });
  await search.fill(query);
  await page
    .getByRole("option", { name: new RegExp(title) })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

test("sign up, find a game, log it with a rating and review, see it in the diary", async ({
  page,
}) => {
  const handle = await signUp(page);
  await openGame(page, "holow knight", "Hollow Knight");

  await page.getByRole("button", { name: "Save a play" }).click();
  const dialog = page.getByRole("dialog");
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
  const review = page.locator("article", { hasText: `Player ${handle}` });
  await expect(review.getByText("This review contains spoilers.")).toBeVisible();
  await review.getByRole("button", { name: "Show review" }).click();
  await expect(review.getByText("The Mantis Lords fight is perfect.")).toBeVisible();
});

test("queue a game and pin it to a profile slot", async ({ page }) => {
  const handle = await signUp(page);
  await openGame(page, "outer wilds", "Outer Wilds");

  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.ok()),
    page.getByLabel("Status").selectOption("queued"),
  ]);
  await page.goto(`/u/${handle}/queue`);
  await expect(page.getByRole("link", { name: "Outer Wilds" })).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("combobox").nth(1).fill("outer");
  await page.getByRole("option", { name: /Outer Wilds/ }).click();
  await page.getByRole("button", { name: "Save slots" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved.");

  await page.goto(`/u/${handle}`);
  await expect(page.getByRole("img", { name: "Outer Wilds" })).toBeVisible();
});

test("signed-out visitors can browse but are asked to sign in to log", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "A diary for the games you play." }),
  ).toBeVisible();
  await page.goto("/search?q=zelda");
  await expect(page.getByRole("link", { name: /Breath of the Wild/ })).toBeVisible();
  await page.goto("/games/final-fantasy-vii-remake");
  await expect(page.getByRole("link", { name: "Sign in to log this game" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Other editions" })).toBeVisible();
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings/);
});
