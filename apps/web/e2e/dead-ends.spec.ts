import { expect, test } from "@playwright/test";
import { gameCardLinks, signUp } from "./helpers";

test("a new player's empty pages say what to do next", async ({ page }) => {
  test.setTimeout(90_000);
  const me = `/u/${await signUp(page, "empty")}`;
  for (const [path, button, to] of [
    ["/rate", "Pick games you've played", "/start"],
    [`${me}/diary`, "Pick games you've played", "/start"],
    [`${me}/diary?view=sessions`, "Log a session", "/log"],
    [`${me}/queue`, "Browse games", "/games"],
    [`${me}/queue?status=finished`, "Pick games you've played", "/start"],
    [`${me}/stats`, "Pick games you've played", "/start"],
    [`${me}/ratings`, "Pick games you've played", "/start"],
    [`${me}/followers`, "Find friends", "/people"],
    [`${me}/following`, "Find friends", "/people"],
    ["/community?scope=following", "Find friends", "/people"],
    ["/community?scope=saved", "Show all conversations", "/community"],
  ] as const) {
    await page.goto(path);
    const next = page.locator("main").getByRole("link", { name: button }).last();
    await expect(next, path).toBeVisible();
    await expect(next, path).toHaveAttribute("href", to);
  }
  // It used to say that they had rated every game they've played.
  await page.goto("/rate");
  await expect(page.getByText("Nothing to rate yet")).toBeVisible();
});

test("someone else's empty pages don't tell visitors what to do", async ({ page, browser }) => {
  const them = `/u/${await signUp(page, "empty")}`;
  const visitor = await (await browser.newContext()).newPage();
  for (const [path, says] of [
    [`${them}/diary`, "No saves yet."],
    [`${them}/diary?view=sessions`, "No sessions yet."],
    [`${them}/queue`, "Nothing here yet."],
    [`${them}/stats`, "No stats yet"],
    [`${them}/followers`, "No followers yet"],
  ] as const) {
    await visitor.goto(path);
    await expect(visitor.getByText(says), path).toBeVisible();
    await expect(
      visitor.getByRole("link", { name: /Pick games|Log a session|Browse games|Find friends/ }),
      path,
    ).toHaveCount(0);
  }
});

test("a search with nothing in it has a way back", async ({ page }) => {
  await page.goto("/games?genre=nothing-like-it");
  await page.getByRole("link", { name: "Show every game" }).click();
  await expect(gameCardLinks(page).first()).toBeVisible();

  await page.goto("/community?q=nothing-like-it");
  await expect(
    page.getByRole("heading", { name: "No conversations match “nothing-like-it”" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Show all conversations" }).click();
  await expect(page).toHaveURL("/community");
});

test("a link that leads nowhere offers what it was about", async ({ page }) => {
  const missing = await page.goto("/games/hadess-ii");
  expect(missing?.status()).toBe(404);
  await expect(page).toHaveTitle("Nothing saved here. · memcard");
  await page.getByRole("link", { name: "Search for “hadess ii”" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("hadess ii");

  await page.goto("/u/nobody_at_all_here");
  await page.getByRole("link", { name: "Look for nobody_at_all_here" }).click();
  await expect(page).toHaveURL("/people?q=nobody_at_all_here");

  await page.goto("/u/nobody_at_all_here/shelves/gone");
  await expect(page.getByRole("link", { name: "See @nobody_at_all_here's profile" })).toBeVisible();

  await page.goto("/releases/1999-13");
  await page.getByRole("link", { name: "Release calendar" }).click();
  await expect(page).toHaveURL("/releases");

  // Nothing to look for: only the way home.
  await page.goto("/nothing-here");
  await expect(page.locator("main").getByRole("link")).toHaveText(["Back home"]);
});
