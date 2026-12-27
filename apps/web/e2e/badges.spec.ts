import { expect, test } from "@playwright/test";
import { dailyAnswer, playedDaily } from "./database";
import { audit, logFinished, openGame, signUp } from "./helpers";

test("logging and reviewing earns badges, shown on the profile with progress for the rest", async ({
  page,
}) => {
  const handle = await signUp(page, "badger");
  await page.goto(`/u/${handle}`);
  // Your own profile shows the empty section, so the full list is easy to find.
  await expect(page.getByRole("heading", { name: "Badges (0)" })).toBeVisible();
  await expect(page.getByText("Log a game to earn the first one.")).toBeVisible();

  await openGame(page, "hades", "Hades");
  await logFinished(page, 4, "Earned my first badge with this.");
  // It's said at once, wherever the save leads, and only then.
  const said = page.getByRole("status").filter({ hasText: "New badge" });
  await expect(said).toHaveText("New badges: First save, First review");
  expect((await page.context().cookies()).map(({ name }) => name)).not.toContain(
    "memcard-new-badges",
  );
  // The bell says so on the page they land on; both came with the same save.
  await page.getByRole("link", { name: "Notifications, 1 unread" }).click();
  const news = page.getByRole("main").getByRole("listitem");
  await expect(news).toHaveCount(1);
  await expect(news).toContainText("First save, First review");
  await audit(page);
  await news.getByRole("link", { name: "You earned 2 badges" }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/badges$`));

  await page.goto(`/u/${handle}`);
  await expect(page.getByRole("heading", { name: "Badges (2)" })).toBeVisible();
  await expect(page.getByText("First save", { exact: true })).toBeVisible();
  await expect(page.getByText("First review", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "All badges" }).click();
  await expect(page.getByRole("heading", { name: /Earned: 2 of \d+/ })).toBeVisible();
  const critic = page.getByRole("listitem").filter({ hasText: "Critic" });
  await expect(critic.getByText("1 of 25")).toBeVisible();
  await audit(page);
});

test("a badge is news once, also one for the daily puzzle", async ({ page }) => {
  const handle = await signUp(page, "medals");
  await playedDaily(handle, [1, 2, 3, 4, 5, 6]);
  await page.goto("/daily");
  await page.getByLabel("Your guess").fill(await dailyAnswer());
  await page.getByRole("button", { name: "Guess", exact: true }).click();
  await expect(page.getByText("Solved! You earned 60 points.")).toBeVisible();
  await expect(page.getByText("New badges: Full week, First try")).toBeVisible();
  await page.getByRole("link", { name: "Notifications, 1 unread" }).click();
  await expect(page.getByRole("main")).toContainText("Full week, First try");

  // Seen: something else that earns nothing new says nothing.
  await expect(page.getByRole("link", { name: "Notifications", exact: true })).toBeVisible();
  await openGame(page, "celeste", "Celeste");
  await logFinished(page, 5);
  await page.getByRole("link", { name: "Notifications, 1 unread" }).click();
  await expect(page.getByRole("link", { name: "You earned a badge: First save" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(2);
  await openGame(page, "hades", "Hades");
  await logFinished(page, 4);
  await expect(page.getByRole("link", { name: "Notifications", exact: true })).toBeVisible();
});
