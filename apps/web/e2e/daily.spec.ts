import { expect, type Page, test } from "@playwright/test";
import { dailyAnswer } from "./database";
import { audit, signUp, uniqueHandle } from "./helpers";

const isWord = (page: Page) =>
  page.getByRole("heading", { name: "Guess the five-letter gaming word" }).isVisible();

async function guess(page: Page, value?: string) {
  // Wrong, whatever the puzzle of the day is.
  const wrong = (await isWord(page)) ? "ZZZZZ" : "Definitely Not The Answer";
  await page.getByLabel("Your guess").fill(value ?? wrong);
  await page.getByRole("button", { name: "Guess", exact: true }).click();
}

test("a player's attempts are kept", async ({ page }) => {
  await signUp(page, "daily");
  await page.goto("/daily");
  await expect(page.getByRole("heading", { name: "Daily games" })).toBeVisible();
  await expect(page.getByText("0 of 6 attempts used")).toBeVisible();
  await guess(page);
  await expect(page.getByText("1 of 6 attempts used")).toBeVisible();

  await page.reload();
  await expect(page.getByText("1 of 6 attempts used")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your friends today" })).toBeVisible();

  if (await isWord(page)) {
    // Tried letters keep their colour on the keyboard, and its keys type the next guess.
    const keyboard = page.getByRole("group", { name: "Letters you've tried" });
    await expect(keyboard.getByRole("button", { name: "Z, not in the word" })).toBeVisible();
    for (const letter of "QUIRK")
      await keyboard.getByRole("button", { name: letter, exact: true }).click();
    await expect(page.getByLabel("Your guess")).toHaveValue("QUIRK");
    await keyboard.getByRole("button", { name: "Delete a letter" }).click();
    await expect(page.getByLabel("Your guess")).toHaveValue("QUIR");
  }
  await audit(page);
});

test("anyone can play without an account, and it comes with them when they get one", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  await page.getByRole("link", { name: "Play today's game" }).click();
  await expect(page).toHaveURL("/daily");
  await expect(page.getByText("0 of 6 attempts used")).toBeVisible();
  await guess(page);
  await expect(page.getByText("1 of 6 attempts used")).toBeVisible();
  await audit(page);

  // The browser remembers.
  await page.reload();
  await expect(page.getByText("1 of 6 attempts used")).toBeVisible();
  await guess(page, await dailyAnswer());
  await expect(page.getByText("Solved in 2 tries!")).toBeVisible();
  await expect(page.getByText(/^Next puzzle in \d+/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Share result" })).toBeVisible();
  await audit(page);

  await page.getByRole("link", { name: "Create your free card" }).click();
  const handle = uniqueHandle("fromdaily");
  await page.getByLabel("Display name").fill(`Player ${handle}`);
  await page.getByLabel("Handle").fill(handle);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/daily");
  await expect(page.getByText("Solved! You earned 50 points.")).toBeVisible();
  await expect(page.getByText("Your guesses came with you")).toBeVisible();
  const board = page.locator("div", {
    has: page.getByRole("heading", { name: "People you follow" }),
  });
  await expect(board.getByText(`Player ${handle} (you)`).last()).toBeVisible();

  // They were given, not copied: whoever comes next to this browser starts from nothing.
  expect(await page.evaluate(() => localStorage.getItem("memcard:daily"))).toBeNull();
});

test("a guess that doesn't get there isn't lost, and a puzzle that ended leads to the new one", async ({
  page,
}) => {
  await page.goto("/daily");
  await expect(page.getByText("0 of 6 attempts used")).toBeVisible();
  await page.route("**/api/v1/daily", (route) => route.abort());
  await guess(page, "CASTLE".slice(0, 5));
  await expect(page.getByText("That guess didn't go through.")).toBeVisible();
  await expect(page.getByLabel("Your guess")).toHaveValue("CASTL");
  await page.unroute("**/api/v1/daily");

  // Midnight has passed on the server.
  await page.route("**/api/v1/daily", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 409, json: { error: "This puzzle is over: there's a new one." } })
      : route.continue(),
  );
  await page.getByRole("button", { name: "Guess", exact: true }).click();
  await expect(page.getByText("This puzzle is over: there's a new one.")).toBeVisible();
  await page.getByRole("button", { name: "Play the new puzzle" }).click();
  await expect(page.getByLabel("Your guess")).toHaveValue("");

  // Without a connection there's no puzzle to show, but there's a way to try again.
  await page.unroute("**/api/v1/daily");
  await page.route("**/api/v1/daily", (route) => route.abort());
  await page.reload();
  await expect(page.getByText("The puzzle didn't load.")).toBeVisible();
  await page.unroute("**/api/v1/daily");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("0 of 6 attempts used")).toBeVisible();
});
