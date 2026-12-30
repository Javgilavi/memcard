import { expect, type Page, test } from "@playwright/test";
import { followPeople, haveGames } from "./database";
import { audit, signUp } from "./helpers";

const cards = (page: Page) => page.getByRole("list", { name: "Games" }).getByRole("listitem");
const steps = (page: Page) => page.getByRole("region", { name: "First steps" });

/** Taps a whole block of the game on top of the pile. */
const rate = (page: Page, blocks: number) =>
  page
    .getByTestId("rating-input")
    .locator(`[data-block="${blocks}"]`)
    .click({ position: { x: 36, y: 20 } });

test("a new player picks the games they've played, rates them and gets suggestions", async ({
  page,
}) => {
  const handle = await signUp(page, "start");
  await expect(page).toHaveURL(/\/start$/);
  await expect(cards(page)).toHaveCount(30);
  await expect(page.getByRole("link", { name: "Skip for now" })).toHaveAttribute("href", "/");
  await audit(page);

  // Not the one that's looked for below: the best-known games come in another order in each database.
  const some = cards(page).filter({ hasNotText: "Disco Elysium" });
  for (let place = 0; place < 5; place++) await some.nth(place).locator("label").click();
  await expect(page.getByText("5 games", { exact: true })).toBeVisible();
  // A second tap takes it out.
  await some.nth(4).locator("label").click();
  await expect(page.getByText("4 games", { exact: true })).toBeVisible();
  // Finished, unless they say otherwise.
  const how = some.nth(0).getByRole("combobox");
  await expect(how).toHaveValue("finished");
  await how.selectOption("Playing");

  // More to choose from, none of them twice.
  await page.getByRole("button", { name: "More games" }).click();
  await expect(cards(page)).toHaveCount(60);
  const names = await page
    .getByRole("list", { name: "Games" })
    .getByRole("checkbox")
    .evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label")));
  expect(new Set(names).size).toBe(60);

  // One in particular, with the keyboard.
  await page.getByLabel("Looking for a particular game?").fill("disco elys");
  await expect(cards(page)).toHaveCount(1);
  await page.getByRole("checkbox", { name: "I've played Disco Elysium" }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByText("5 games", { exact: true })).toBeVisible();
  await audit(page);
  await page.getByLabel("Looking for a particular game?").fill("");
  await expect(cards(page)).toHaveCount(60);
  await page.getByLabel("Looking for a particular game?").fill("zzzz no such game");
  await expect(page.getByText("Nothing found for “zzzz no such game”.")).toBeVisible();

  // All in the library at once, and on to rate them: not the one they're still playing.
  await page.getByRole("button", { name: "Add to my card" }).click();
  await expect(page).toHaveURL(/\/rate$/);
  await expect(page.getByText("1 of 4")).toBeVisible();
  for (const place of [1, 2, 3, 4]) {
    await expect(page.getByText(`${place} of 4`)).toBeVisible();
    await rate(page, 5);
  }
  await page.getByRole("link", { name: "See your suggestions" }).click();
  await expect(page.getByRole("heading", { name: /^Because you loved / }).first()).toBeVisible();
  await page.goto(`/u/${handle}/queue?status=finished`);
  await expect(page.getByRole("link", { name: /^Disco Elysium/ })).toBeVisible();
});

test("the games of a console they had, next to the ones already chosen", async ({ page }) => {
  const handle = await signUp(page, "consoles");
  await cards(page).first().locator("label").click();
  await expect(page.getByText("1 game", { exact: true })).toBeVisible();

  const consoles = page.getByRole("group", { name: "What did you play on?" });
  await expect(consoles.getByRole("button", { name: "Everything" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await consoles.getByRole("button", { name: "Switch", exact: true }).click();
  await expect(consoles.getByRole("button", { name: "Switch", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const zelda = page.getByRole("checkbox", { name: /^I've played The Legend of Zelda: / });
  await expect(zelda.first()).toBeAttached();
  await zelda.first().focus();
  await page.keyboard.press("Space");
  await expect(page.getByText("2 games", { exact: true })).toBeVisible();
  await audit(page);

  // Back to all of them, as they were.
  await consoles.getByRole("button", { name: "Everything" }).click();
  await expect(cards(page)).toHaveCount(30);
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(1);

  // Without a connection it stays where it was, and says so.
  await page.context().setOffline(true);
  await consoles.getByRole("button", { name: "PlayStation 4", exact: true }).click();
  await expect(page.getByText(/connection/i).first()).toBeVisible();
  await expect(consoles.getByRole("button", { name: "Everything" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(cards(page)).toHaveCount(30);
  await page.context().setOffline(false);

  // What was chosen on every one of them is saved together.
  await page.getByRole("button", { name: "Add to my card" }).click();
  await expect(page.getByText("1 of 2")).toBeVisible();
  await page.goto(`/u/${handle}/queue?status=finished`);
  await expect(page.getByRole("link", { name: /^The Legend of Zelda: / })).toBeVisible();

  // A link can start with one.
  await page.goto("/start?on=switch");
  await expect(consoles.getByRole("button", { name: "Switch", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(zelda.first()).toBeAttached();

  // And settings lead here, since no console can be linked.
  await page.goto("/settings/connections");
  await page.getByRole("link", { name: "Pick games you've played" }).click();
  await expect(consoles).toBeVisible();
});

test("the front page says what's left to do, until it's done or closed", async ({ page }) => {
  const handle = await signUp(page, "steps");
  await page.goto("/");
  await expect(steps(page).getByText("0 of 4")).toBeVisible();
  // Instead of rows with nothing in them.
  await expect(page.getByRole("heading", { name: "Now playing" })).toHaveCount(0);
  await expect(steps(page).getByRole("link", { name: "Rate them" })).toHaveAttribute(
    "href",
    "/start",
  );
  await audit(page);

  await haveGames(handle, {
    hades: "finished",
    celeste: "finished",
    "portal-2": "playing",
    valheim: "paused",
    "stardew-valley": "dropped",
  });
  await followPeople(handle, 1);
  await page.reload();
  await expect(steps(page).getByText("2 of 4")).toBeVisible();
  await expect(steps(page).getByRole("listitem").first()).toContainText("(done)");
  await expect(page.getByRole("heading", { name: "Now playing" })).toBeVisible();
  await steps(page).getByRole("link", { name: "Rate them" }).click();
  await expect(page).toHaveURL(/\/rate$/);

  await page.goto("/");
  await page.getByRole("button", { name: "Hide the first steps" }).click();
  await expect(steps(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Now playing" })).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
});

test("whoever signs up on their way to a page gets there", async ({ page }) => {
  await page.goto("/start");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fstart$/);
  await page.goto("/sign-up?next=%2Fgames%2Fhades");
  const handle = `next_${Date.now().toString(36)}`;
  await page.getByLabel("Display name").fill("On the way");
  await page.getByLabel("Handle").fill(handle);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/games\/hades$/);
});
