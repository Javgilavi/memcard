import { type Browser, expect, type Page, test } from "@playwright/test";
import { rateGames } from "./database";
import { audit, signUp } from "./helpers";

/** Someone else, who has rated some games. */
async function another(browser: Browser, ratings: Record<string, number>) {
  const context = await browser.newContext();
  const handle = await signUp(await context.newPage(), "ana");
  await context.close();
  await rateGames(handle, ratings);
  return handle;
}

/** Rates a game of the list, from 1 to 5 whole blocks. */
const rate = (page: Page, title: string, blocks: number) =>
  page
    .getByRole("slider", { name: `Your rating of ${title}` })
    .locator(`[data-block="${blocks}"]`)
    .click({ position: { x: 28, y: 18 } });

test("two players see how close their tastes are", async ({ browser, page }) => {
  const ana = await another(browser, {
    hades: 10,
    celeste: 9,
    "stardew-valley": 2,
    "hollow-knight": 8,
    "portal-2": 9,
    "outer-wilds": 10,
  });
  const me = await signUp(page, "luis");

  // Nothing in common yet: a few taps right there are enough.
  await page.goto(`/u/${ana}`);
  await page.getByRole("link", { name: "Compare tastes" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`You and Player ${ana}`);
  await expect(page.getByText(`Rate 5 more games that Player ${ana} has rated`)).toBeVisible();
  await expect(page.getByRole("button", { name: "See your match" })).toBeDisabled();
  await audit(page);
  await rate(page, "Hades", 5);
  await rate(page, "Celeste", 5);
  await rate(page, "Stardew Valley", 5);
  await rate(page, "Hollow Knight", 4);
  await expect(page.getByText("4 of 5 in common")).toBeVisible();
  await rate(page, "Portal 2", 5);
  await expect(page.getByText("5 of 5 in common")).toBeVisible();
  await page.getByRole("button", { name: "See your match" }).click();

  // 0, 1, 8, 0 and 1 half blocks apart: 100, 80, 0, 100 and 80.
  await expect(page.getByText("72%", { exact: true })).toBeVisible();
  await expect(page.getByText("You agree more often than not.")).toBeVisible();
  await expect(page.getByText("Going by the 5 games you both rated.")).toBeVisible();
  const row = (name: string) => page.getByRole("region", { name });
  await expect(row("You both love").getByRole("listitem")).toHaveCount(4);
  await expect(row("You don't agree on").getByRole("listitem")).toHaveCount(1);
  await expect(row("You don't agree on").getByTitle("Stardew Valley")).toBeVisible();
  // What one loves is an idea for the other.
  const ideas = row(`Player ${ana} loves these`);
  await ideas.getByRole("button", { name: "Queue: Outer Wilds" }).click();
  await expect(ideas.getByRole("button", { name: "Queued: Outer Wilds" })).toBeVisible();
  await audit(page);

  // It shows on their profile, and next to the people one follows.
  await page.goto(`/u/${ana}`);
  await expect(page.getByRole("link", { name: "72% match" })).toBeVisible();
  await page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(page.getByRole("button", { name: "Following" })).toBeEnabled();
  await page.goto(`/u/${me}/following`);
  await expect(page.locator("main").getByText("72% match")).toBeVisible();
  await page.goto(`/u/${me}/compare`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Who shares your taste?" }),
  ).toBeVisible();
  await audit(page);
  await page.getByRole("link", { name: new RegExp(`Player ${ana}`) }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`You and Player ${ana}`);

  // Whoever is blocked isn't compared any more.
  await page.goto(`/u/${ana}`);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: /^Block/ }).click();
  await expect(page.getByRole("link", { name: "72% match" })).toHaveCount(0);
  await page.goto(`/u/${ana}/compare`);
  await expect(page).toHaveURL(new RegExp(`/u/${ana}$`));
});

test("a friend who gets the link is told what it is, and comes back to it after joining", async ({
  browser,
  page,
}) => {
  const ana = await another(browser, { hades: 10 });
  await page.goto(`/u/${ana}/compare`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    `Is your taste in games like Player ${ana}'s?`,
  );
  await expect(page.getByRole("heading", { name: `Games Player ${ana} loves` })).toBeVisible();
  await audit(page);
  const picture = await page.request.get(`/u/${ana}/compare/opengraph-image`);
  expect(picture.headers()["content-type"]).toBe("image/png");

  await page.getByRole("link", { name: "Create your free card" }).click();
  const me = `luis_${Date.now().toString(36)}`;
  await page.getByLabel("Display name").fill("Luis");
  await page.getByLabel("Handle").fill(me);
  await page.getByLabel("Email").fill(`${me}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${ana}/compare$`));
  // One game isn't enough for anybody.
  await expect(
    page.getByText(`Player ${ana} hasn't rated enough games to tell yet.`),
  ).toBeVisible();
});
