import { expect, type Page, test } from "@playwright/test";
import { dailyAnswer, playedDaily } from "./database";
import { audit, signUp, uniqueHandle } from "./helpers";

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const today = () => daysAgo(0);
/** "25 December", as the calendar of past puzzles calls it. */
const inWords = (day: string) =>
  new Date(day).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long" });
const copied = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

const isWord = (page: Page) =>
  page.getByRole("heading", { name: "Guess the five-letter gaming word" }).isVisible();

async function guess(page: Page, value?: string) {
  // Wrong, whatever the puzzle of the day is.
  const wrong = (await isWord(page)) ? "ZZZZZ" : "Definitely Not The Answer";
  await page.getByLabel("Your guess").fill(value ?? wrong);
  await page.getByRole("button", { name: "Guess", exact: true }).click();
}

/** Gets an account from the page of a puzzle. */
async function join(page: Page, prefix: string) {
  await page.getByRole("link", { name: "Create your free card" }).click();
  const handle = uniqueHandle(prefix);
  await page.getByLabel("Display name").fill(`Player ${handle}`);
  await page.getByLabel("Handle").fill(handle);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  return handle;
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

  const handle = await join(page, "fromdaily");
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

test("days in a row count, and are part of the result", async ({ browser }) => {
  const context = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  const handle = await signUp(page, "streak");
  await playedDaily(handle, [1, 2, 4]);
  await page.goto("/");
  await expect(page.getByText("2 days in a row. Keep it going!")).toBeVisible();

  await page.goto("/daily");
  const record = page.getByRole("region", { name: "Your record" });
  await expect(record.getByRole("definition")).toHaveText(["3", "3", "2", "2"]);
  await guess(page, await dailyAnswer());
  await expect(page.getByText("Solved! You earned 60 points.")).toBeVisible();
  await expect(record.getByRole("definition")).toHaveText(["4", "4", "3", "3"]);
  await page.getByRole("button", { name: "Share result" }).click();
  await expect(page.getByText("Copied. Paste it to your friends.")).toBeVisible();
  // The result doesn't say whose it is; a challenge does. A word has five squares.
  expect(await copied(page)).toMatch(/ 1\/6\n\n🟩+\n🔥 3 days in a row\n\n.*\/daily#1-[\d-]+$/su);
  await page.getByRole("button", { name: "Challenge a friend" }).click();
  await expect
    .poll(() => copied(page))
    .toMatch(new RegExp(`at the first try\\. Can you\\?\\n.*/daily#${handle}-1-${today()}$`));
  await audit(page);

  // Finished: Home has nothing left to remind of.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your memcard" })).toBeAttached();
  await expect(page.getByText("days in a row")).toHaveCount(0);
});

test("whoever opens a challenge sees what there is to beat, and in the end who won", async ({
  browser,
}) => {
  const context = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  await page.goto(`/daily#ana-3-${today()}`);
  await expect(page.getByText("@ana solved it in 3 tries. Can you beat that?")).toBeVisible();
  await audit(page);

  await guess(page, await dailyAnswer());
  await expect(page.getByText("@ana needed 2 more tries. You win!")).toBeVisible();
  await expect(page.getByRole("link", { name: "See @ana's card" })).toHaveAttribute(
    "href",
    "/u/ana",
  );
  await audit(page);
  await page.getByRole("button", { name: "Challenge a friend" }).click();
  await expect(page.getByText("Copied. Paste it to your friends.")).toBeVisible();
  expect(await copied(page)).toContain(`/daily#1-${today()}`);

  // Theirs isn't signed: there's no account behind it.
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(`/daily#1-${today()}`);
  await expect(friend.getByText("Your friend solved it at the first try. Can you?")).toBeVisible();
  // Not everything after a # is a challenge.
  await friend.goto(`/daily#ana-9-${today()}`);
  await expect(friend.getByLabel("Your guess")).toBeVisible();
  await expect(friend.getByText(/solved it|sent you/)).toHaveCount(0);
});

test("whoever joins from a puzzle comes back to it, and to whoever challenged them", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/daily#ana-3-${today()}`);
  await expect(page.getByText("@ana solved it in 3 tries. Can you beat that?")).toBeVisible();
  await join(page, "challenged");
  await expect(page).toHaveURL(`/daily#ana-3-${today()}`);
  await expect(page.getByText("@ana solved it in 3 tries. Can you beat that?")).toBeVisible();

  // An earlier day's, with what they had guessed.
  const other = await (await browser.newContext()).newPage();
  const day = daysAgo(2);
  await other.goto(`/daily/${day}#ana-2-${day}`);
  await guess(other);
  await expect(other.getByText("1 of 6 attempts used")).toBeVisible();
  await join(other, "earlier");
  await expect(other).toHaveURL(`/daily/${day}#ana-2-${day}`);
  await expect(other.getByText("1 of 6 attempts used")).toBeVisible();
  await expect(other.getByText("@ana solved it in 2 tries. Can you beat that?")).toBeVisible();
});

test("a challenge that's opened days later still has its puzzle", async ({ browser }) => {
  const context = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  const day = daysAgo(2);
  await page.goto(`/daily#ana-2-${day}`);
  await expect(page.getByText("@ana sent you an earlier puzzle. This is today's.")).toBeVisible();
  await audit(page);
  await page.getByRole("link", { name: "Play that one" }).click();
  await expect(page).toHaveURL(`/daily/${day}#ana-2-${day}`);
  await expect(page.getByText("@ana solved it in 2 tries. Can you beat that?")).toBeVisible();
  await guess(page, await dailyAnswer(day));
  await expect(page.getByText("@ana needed one more try. You win!")).toBeVisible();

  // And it can go on to someone else.
  await page.getByRole("button", { name: "Challenge a friend" }).click();
  await expect
    .poll(() => copied(page))
    .toMatch(
      new RegExp(
        `I solved memcard's puzzle of ${inWords(day)} \\d+ at the first try\\. Can you\\?\\n.*/daily/${day}#1-${day}$`,
      ),
    );
});

test("anyone can play the puzzles they missed, and those come with them too", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  const main = page.getByRole("main");
  const day = daysAgo(1);
  await page.goto("/daily");
  await main.getByRole("link", { name: "All past puzzles" }).click();
  await expect(page).toHaveURL("/daily/past");
  await expect(main.getByRole("link", { name: /^4 October, Clues$/ })).toBeVisible();
  await expect(main.getByText(/ of \d+ played$/)).toHaveCount(0);
  await audit(page);

  await main.getByRole("link", { name: new RegExp(`^${inWords(day)}, \\w+$`) }).click();
  await expect(page).toHaveURL(`/daily/${day}`);
  await guess(page);
  await expect(page.getByText("1 of 6 attempts used")).toBeVisible();
  await page.goBack();
  const cell = main.getByRole("link", { name: new RegExp(`^${inWords(day)}, `) });
  await expect(cell).toHaveAccessibleName(/: started$/);
  await cell.click();
  await guess(page, await dailyAnswer(day));
  await expect(page.getByText("Solved in 2 tries!")).toBeVisible();
  await audit(page);
  // One leads to the next.
  await main.getByRole("link", { name: `Play the one of ${inWords(daysAgo(2))}` }).click();
  await expect(page).toHaveURL(`/daily/${daysAgo(2)}`);
  await expect(page.getByText("0 of 6 attempts used")).toBeVisible();
  await main.getByRole("link", { name: "← Past puzzles" }).click();
  await expect(cell).toHaveAccessibleName(/: solved in 2 tries$/);
  await expect(main.getByText(/^1 of \d+ played$/)).toHaveCount(2);
  await audit(page);

  await signUp(page, "missed");
  await page.goto("/daily/past");
  await expect(page.getByText("Your guesses came with you")).toBeVisible();
  await expect(cell).toHaveAccessibleName(/: solved in 2 tries$/);
  expect(await page.evaluate(() => localStorage.getItem("memcard:daily"))).toBeNull();
  // It wasn't played on its day: there's nothing to record yet.
  await page.goto("/daily");
  await expect(page.getByLabel("Your guess")).toBeVisible();
  await expect(page.getByRole("region", { name: "Your record" })).toHaveCount(0);
});

test("past puzzles are for fun: no points, and no days in a row", async ({ page }) => {
  const main = page.getByRole("main");
  const handle = await signUp(page, "late");
  await playedDaily(handle, [1, 3]);
  await page.goto("/daily/past");
  await expect(main.getByText(/^2 of \d+ played$/).first()).toBeVisible();
  await main.getByRole("link", { name: new RegExp(`^${inWords(daysAgo(1))}, `) }).click();
  await expect(page.getByText("You solved it on its day, for 60 points.")).toBeVisible();
  await page.goBack();
  // It offers the latest that's left. Today's, which isn't one of the past, has its own page.
  await main.getByRole("link", { name: `Play the one of ${inWords(daysAgo(2))}` }).click();
  await expect(page).toHaveURL(`/daily/${daysAgo(2)}`);
  await guess(page, await dailyAnswer(daysAgo(2)));
  await expect(page.getByText("Solved at the first try!")).toBeVisible();
  await expect(page.getByText(/You earned/)).toHaveCount(0);
  await expect(main.getByRole("link", { name: /^Play the one of/ })).toHaveAccessibleName(
    `Play the one of ${inWords(daysAgo(4))}`,
  );
  await audit(page);
  await page.goto("/daily");
  const record = page.getByRole("region", { name: "Your record" });
  await expect(record.getByRole("definition")).toHaveText(["2", "2", "1", "1"]);
  await page.goto("/daily/past");
  await expect(main.getByText(/^3 of \d+ played$/).first()).toBeVisible();
});

test("every day has an address, but nobody plays tomorrow's", async ({ page }) => {
  const tomorrow = daysAgo(-1);
  for (const day of ["2026-10-03", "2026-13-01", "yesterday"])
    expect((await page.goto(`/daily/${day}`))?.status(), day).toBe(404);
  await page.goto(`/daily/${today()}`);
  await expect(page.getByLabel("Your guess")).toBeVisible();
  await page.goto(`/daily/${tomorrow}`);
  await expect(page.getByText("This puzzle isn't out yet.")).toBeVisible();
  // With an account, that page doesn't exist.
  await expect(page.getByRole("link", { name: "Create your free card" })).toHaveAttribute(
    "href",
    "/sign-up?next=%2Fdaily",
  );
  await audit(page);

  await signUp(page, "future");
  await page.goto(`/daily/${today()}`);
  await expect(page).toHaveURL("/daily");
  expect((await page.goto(`/daily/${tomorrow}`))?.status()).toBe(404);
});

test("a cover opens where the server says, and a game of the same series is a hint", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  // Which kind of puzzle there is depends on the day: this one is always a cover.
  const puzzle = {
    day: "2027-01-01",
    kind: "cover",
    subject: "game",
    clues: [],
    points: 0,
    finished: false,
    solved: false,
    answer: null,
    game: null,
    coverSrc: "/covers/hades.webp",
  };
  await page.route("**/api/v1/daily", (route) => {
    const guesses: string[] = route.request().postDataJSON()?.guesses ?? [];
    return route.fulfill({
      json: {
        ...puzzle,
        guesses: guesses.map((value) => ({
          value,
          marks: null,
          how: value === "Bastion" ? "miss" : "close",
        })),
        open: [1, 0, 4].slice(0, guesses.length + 1),
      },
    });
  });
  await page.goto("/daily");
  const open = page.locator("#daily-cover-reveal path");
  await expect(open).toHaveCount(1);
  await expect(open).toHaveAttribute("d", /^M166 19/);
  await guess(page, "Bastion");
  await expect(open).toHaveCount(2);
  await guess(page, "Hades II: a very long title that needs more than a line on a phone");
  const guesses = page.getByRole("region", { name: "Previous guesses" });
  await expect(guesses.getByText("Same series")).toHaveCount(1);
  await expect(page.getByText("2 of 6 attempts used")).toBeVisible();
  await audit(page);
});

test("a guess that doesn't get there isn't lost, and a puzzle that ended leads to the new one", async ({
  page,
}) => {
  await page.goto("/daily");
  await expect(page.getByText("0 of 6 attempts used")).toBeVisible();
  await page.route("**/api/v1/daily", (route) => route.abort());
  await guess(page, "CASTLE".slice(0, 5));
  await expect(page.getByText("memcard can't be reached.")).toBeVisible();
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
  await expect(page.getByRole("link", { name: "Finish this one" })).toHaveAttribute(
    "href",
    `/daily/${today()}`,
  );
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
