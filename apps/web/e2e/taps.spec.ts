import { expect, type Page, test } from "@playwright/test";
import { startDiscussions } from "./database";
import { openGame, signUp, siteChanges } from "./helpers";

// Buttons that ask the server for something. Without an answer, they go back to how things are and
// say why; the page stays where it was.

const noConnection = (page: Page) =>
  page.getByRole("status").filter({ hasText: "memcard can't be reached." });

test("taps without a connection undo themselves and say so", async ({ browser, page, context }) => {
  const other = await browser.newPage();
  const ana = await signUp(other, "ana");
  await other.close();

  await signUp(page, "taps");
  await page.goto(`/u/${ana}`);
  const follow = page.getByRole("button", { name: /^Follow/ });
  await context.setOffline(true);
  await follow.click();
  await expect(noConnection(page)).toBeVisible();
  await expect(follow).toHaveText("Follow");
  await expect(follow).toHaveAttribute("aria-pressed", "false");
  await context.setOffline(false);
  await follow.click();
  await expect(page.getByText(`You're following Player ${ana}`)).toBeVisible();

  await openGame(page, "hades", "Hades");
  const queued = page.getByRole("button", { name: "Queued", exact: true });
  await context.setOffline(true);
  await queued.click();
  await expect(queued).toBeEnabled();
  await queued.click();
  // Said once, however many taps it was.
  await expect(noConnection(page)).toHaveCount(1);
  await expect(queued).toHaveAttribute("aria-pressed", "false");
  // In a dialog it's said there: a toast would be behind it.
  await page.getByRole("button", { name: "Recommend", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText("memcard can't be reached.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await context.setOffline(false);
  await queued.click();
  await expect(page.getByText("Added to your queue")).toBeVisible();
  await expect(queued).toHaveAttribute("aria-pressed", "true");
});

test("one-button forms leave the page where it was when they can't be sent", async ({
  page,
  context,
}) => {
  const handle = await signUp(page, "buttons");
  await startDiscussions(handle, ["debate"]);
  await page.goto("/community");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Something to say about it (debate)" })
    .first()
    .click();
  const title = page.getByRole("heading", { level: 1, name: /Something to say about it/ });
  await expect(title).toBeVisible();
  const address = page.url();
  const save = page.getByRole("button", { name: /Save for later|Saved/ });

  await context.setOffline(true);
  await save.click();
  await expect(noConnection(page)).toBeVisible();
  await expect(save).toHaveAttribute("aria-pressed", "false");
  await context.setOffline(false);

  // The page is from before the site changed.
  await siteChanges(page);
  await save.click();
  await expect(page.getByText("Reload the page and try again.")).toBeVisible();
  await page.unrouteAll();

  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "true");

  const remove = page.getByRole("button", { name: "Delete", exact: true });
  await page.locator("summary", { hasText: "Delete" }).click();
  await context.setOffline(true);
  await remove.click();
  await expect(noConnection(page)).toBeVisible();
  await expect(title).toBeVisible();
  await context.setOffline(false);
  await remove.click();
  await expect(page).toHaveURL(/\/community$/);
  expect((await page.request.get(address)).status()).toBe(404);
});

test("a tap after the session ended leads to signing in", async ({ browser, page, context }) => {
  const other = await browser.newPage();
  const ana = await signUp(other, "ana");
  await other.close();
  await signUp(page, "ended");
  await page.goto(`/u/${ana}`);
  await context.clearCookies();
  await page.getByRole("button", { name: /^Follow/ }).click();
  await expect(page).toHaveURL(/\/sign-in/);
});
