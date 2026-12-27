import { type Browser, expect, type Page, test } from "@playwright/test";
import { giveLongName, startFollowing } from "./database";
import { audit, logFinished, signUp } from "./helpers";

/** Someone who follows a player, in a browser of their own. */
async function follower(browser: Browser, of: string, prefix = "luis") {
  const page = await (await browser.newContext()).newPage();
  const handle = await signUp(page, prefix);
  await startFollowing(handle, of);
  return { page, handle, name: `Player ${handle}` };
}

const sheet = (page: Page) => page.getByRole("dialog");
const ask = (page: Page) => page.getByRole("button", { name: "Played with someone?" }).click();

test("saying who a game was played with, and having it in one's own diary", async ({
  browser,
  page,
}) => {
  test.setTimeout(90_000);
  const ana = await signUp(page, "ana");
  await page.goto("/games/portal-2");
  await page.getByRole("button", { name: "Save a play" }).click();
  await ask(page);
  await expect(sheet(page).getByText("nobody does yet")).toBeFocused();

  const luis = await follower(browser, ana);
  await page.goto("/games/portal-2");
  await page.getByRole("button", { name: "Save a play" }).click();
  await ask(page);
  const box = sheet(page).getByRole("checkbox", { name: luis.name });
  await expect(box).toBeFocused();
  await audit(page);
  await box.check();
  await sheet(page)
    .locator('[data-block="4"]')
    .click({ position: { x: 30, y: 18 } });
  await sheet(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/saves\//);
  await expect(page.getByRole("article").getByRole("link", { name: luis.name })).toBeVisible();
  const anas = page.url();

  // Luis hears about it, and can have it in one go.
  await luis.page.goto("/notifications");
  await luis.page
    .getByRole("link", { name: `Player ${ana} says you played Portal 2 together` })
    .click();
  await expect(luis.page).toHaveURL(anas);
  const says = luis.page.getByRole("region", {
    name: `Player ${ana} says you played this together`,
  });
  await expect(says).toBeVisible();
  await audit(luis.page);
  await says.getByRole("button", { name: "Add it to your diary" }).click();
  await expect(sheet(luis.page).getByRole("checkbox", { name: `Player ${ana}` })).toBeChecked();
  await expect(sheet(luis.page).getByLabel("Finished", { exact: true }).last()).not.toHaveValue("");
  await audit(luis.page);
  await sheet(luis.page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(luis.page).not.toHaveURL(anas);
  await expect(luis.page.getByRole("heading", { name: "Portal 2" })).toBeVisible();
  await expect(
    luis.page.getByRole("article").getByRole("link", { name: `Player ${ana}` }),
  ).toBeVisible();
  // It isn't offered twice.
  await luis.page.goto(anas);
  await expect(says.getByText("It's in your diary too.")).toBeVisible();
  await expect(says.getByRole("link", { name: "See yours" })).toBeVisible();
  // Their feed says it was with them, and comparing tastes starts with it.
  await luis.page.goto("/feed");
  await expect(luis.page.getByRole("article").first()).toContainText("with you");
  await luis.page.goto(`/u/${ana}/compare`);
  const together = luis.page.getByRole("region", { name: "Games you've played together" });
  await expect(together.getByTitle("Portal 2")).toBeVisible();
  await audit(luis.page);
  await luis.page.context().close();
});

test("taking one's name off, for good", async ({ browser, page }) => {
  const ana = await signUp(page, "ana");
  const luis = await follower(browser, ana);
  const longName = "W".repeat(50);
  await giveLongName(luis.handle);
  await page.goto("/games/portal-2");
  await page.getByRole("button", { name: "Save a play" }).click();
  await ask(page);
  await sheet(page).getByRole("checkbox", { name: longName }).check();
  // However long a name is, the form doesn't scroll sideways.
  expect(await sheet(page).evaluate((form) => form.scrollWidth - form.clientWidth)).toBe(0);
  await sheet(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/saves\//);
  const saved = page.url();

  await luis.page.goto(saved);
  luis.page.on("dialog", (dialog) => dialog.accept());
  await luis.page.getByRole("button", { name: "That wasn't me" }).click();
  await expect(luis.page.getByText("Your name is off.")).toBeVisible();
  await expect(luis.page.getByRole("article").getByText("Played with")).toHaveCount(0);
  await luis.page.goto("/notifications");
  await expect(luis.page.getByText("says you played")).toHaveCount(0);

  // Naming them again doesn't bring it back.
  await page.goto(`${saved}/edit`);
  await ask(page);
  await page.getByRole("checkbox", { name: longName }).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(saved);
  await expect(page.getByRole("article").getByText("Played with")).toHaveCount(0);
  await luis.page.context().close();
});

test("a name stays when the save fails, and with a review that's half written", async ({
  browser,
  page,
  context,
}) => {
  const ana = await signUp(page, "ana");
  const luis = await follower(browser, ana);
  await luis.page.context().close();
  await page.goto("/games/portal-2");
  await page.getByRole("button", { name: "Save a play" }).click();
  const form = sheet(page);
  const box = form.getByRole("checkbox", { name: luis.name });
  await form.getByLabel("Started").fill("2026-05-02");
  await form.getByLabel("Finished", { exact: true }).last().fill("2026-05-01");
  await form.getByLabel("Review").fill("Better with two.");
  await context.setOffline(true);
  await ask(page);
  await expect(form.getByRole("alert")).toContainText("memcard can't be reached.");
  await context.setOffline(false);
  await ask(page);
  await box.check();
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form.getByText("Finish date is before the start date")).toBeVisible();
  await expect(box).toBeChecked();

  // The page goes: who was named comes back by itself, and doesn't take the keyboard with it.
  await page.reload();
  await page.getByRole("button", { name: "Go on with your review" }).click();
  await expect(box).toBeChecked();
  await expect(box).not.toBeFocused();
  await form.getByLabel("Finished", { exact: true }).last().fill("2026-05-03");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/saves\//);
  await expect(page.getByRole("article").getByRole("link", { name: luis.name })).toBeVisible();
});

test("logging without naming anyone asks for nobody", async ({ page }) => {
  await signUp(page, "ana");
  await page.goto("/games/hades");
  await logFinished(page, 5);
  await expect(page.getByRole("article").getByText("Played with")).toHaveCount(0);
});
