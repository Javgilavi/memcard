import { expect, test } from "@playwright/test";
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
