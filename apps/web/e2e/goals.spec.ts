import { type Browser, expect, type Page, test } from "@playwright/test";
import { audit, logFinished, signUp } from "./helpers";

const today = new Date().toISOString().slice(0, 10);
const year = Number(today.slice(0, 4));

/** Sets a goal with one tap on a suggestion. */
async function setGoal(page: Page, handle: string, pace: string) {
  await page.goto(`/u/${handle}/goals/${year}`);
  await page.getByRole("button", { name: pace }).click();
  await expect(page.getByText(/^0 of \d+ games finished\.$/)).toBeVisible();
}

async function visit(browser: Browser, path: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(path);
  return page;
}

test("a goal for the year fills its card with the games finished", async ({ page, browser }) => {
  const handle = await signUp(page, "goal");
  const goalPage = `/u/${handle}/goals/${year}`;

  await page.goto(goalPage);
  await expect(
    page.getByRole("heading", { level: 1, name: `How many games will you finish in ${year}?` }),
  ).toBeVisible();
  await audit(page);
  await page.getByRole("button", { name: "One a month" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: `Player ${handle} wants to finish 12 games` }),
  ).toBeVisible();
  await expect(page.getByText("0 of 12 games finished.")).toBeVisible();
  // The first free slot leads to something to play.
  await expect(page.getByRole("link", { name: "Pick what to play next" })).toHaveAttribute(
    "href",
    "/next",
  );

  // Finishing a game fills a slot, and its page says how the goal is going.
  await page.goto("/games/hades");
  await logFinished(page, 5);
  const strip = page.getByRole("link", { name: `Goal for ${year}` });
  await expect(strip).toContainText("1 of 12");
  await strip.click();
  await expect(page).toHaveURL(goalPage);
  const card = page.getByRole("region", { name: `Memory card ${year}` });
  await expect(card.getByRole("link", { name: "Hades" })).toBeVisible();
  await expect(card.getByText("1/12")).toBeVisible();

  // Any number will do. A game marked as finished counts once it has a day.
  await page.getByText("Change the goal").click();
  await page.getByLabel("Another number").fill("2");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("1 of 2 games finished.")).toBeVisible();
  await page.goto("/games/celeste");
  await page.getByRole("button", { name: "Finished", exact: true }).click();
  await expect(page.getByRole("button", { name: "Finished", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.goto(goalPage);
  await expect(page.getByLabel("When you finished Celeste")).toHaveValue(today);
  await audit(page);
  await page.getByRole("button", { name: "Count it" }).click();
  await expect(page.getByText("2 of 2 games finished. Goal reached!")).toBeVisible();
  await expect(card.getByRole("link")).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Finished, but when?" })).toHaveCount(0);
  await audit(page);

  // Anyone can see it, and it shares as its own picture.
  const visitor = await visit(browser, goalPage);
  await expect(visitor.getByText("2 of 2 games finished. Goal reached!")).toBeVisible();
  await expect(visitor.getByText("Change the goal")).toHaveCount(0);
  await expect(visitor.getByRole("link", { name: "Create your free card" })).toBeVisible();
  const image = await visitor.locator('meta[property="og:image"]').first().getAttribute("content");
  expect(image).toContain(`/goals/${year}/opengraph-image`);
  expect((await visitor.request.get(image!)).headers()["content-type"]).toBe("image/png");
  await visitor.context().close();

  // Taking it back leaves the games where they were.
  await page.getByText("Change the goal").click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Remove this goal" }).click();
  await expect(page.getByRole("button", { name: "One a month" })).toBeVisible();
  await page.goto(`/u/${handle}/diary`);
  await expect(page.getByRole("link", { name: /Celeste/ }).first()).toBeVisible();
});

test("the goals of the people you follow show next to yours", async ({ page, browser }) => {
  const pal = await (await browser.newContext()).newPage();
  const palHandle = await signUp(pal, "goalpal");
  await setGoal(pal, palHandle, "One a week");
  // How far they are is for everyone; being behind is for them alone.
  await page.goto(`/u/${palHandle}`);
  await expect(page.getByRole("link", { name: `Goal for ${year}` })).toContainText("0 of 52");

  const handle = await signUp(page, "goalme");
  await page.goto(`/u/${palHandle}/goals/${year}`);
  await expect(page.getByText("0 of 52 games finished.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Follow" }).click();
  await expect(page.getByRole("button", { name: "Following" })).toBeEnabled();

  await setGoal(page, handle, "Two a month");
  const followed = page.locator("section", {
    has: page.getByRole("heading", { name: "People you follow" }),
  });
  const theirs = followed.getByRole("link", { name: new RegExp(`Player ${palHandle}`) });
  await expect(theirs).toContainText("0 of 52");
  await theirs.click();
  await expect(page).toHaveURL(`/u/${palHandle}/goals/${year}`);
  await pal.context().close();
});

test("only years that can have a goal have a page, and /goals opens your own", async ({ page }) => {
  await page.goto("/goals");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fgoals$/);

  const handle = await signUp(page, "goalyear");
  for (const other of [2025, year + 2, "soon"])
    expect((await page.request.get(`/u/${handle}/goals/${other}`)).status()).toBe(404);

  // Before there's a goal, to the form for the year people think about by then.
  const ahead = today.slice(5) >= "12-15" ? year + 1 : year;
  await page.goto("/goals");
  await expect(page).toHaveURL(`/u/${handle}/goals/${ahead}`);
  await expect(page.getByRole("button", { name: "One a month" })).toBeVisible();
  await setGoal(page, handle, "One a month");
  await page.goto("/goals");
  await expect(page).toHaveURL(`/u/${handle}/goals/${year}`);
});

test("Home invites you to set a goal around New Year, until you close it", async ({ page }) => {
  await signUp(page, "goalhome");
  await page.goto("/");
  const invitation = page.getByRole("link", { name: "Set a goal" });
  // Not while there's still somewhere to start.
  await expect(page.getByRole("region", { name: "First steps" })).toBeVisible();
  await expect(invitation).toHaveCount(0);
  await page.getByRole("button", { name: "Hide the first steps" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Now playing" })).toBeVisible();
  if (today.slice(5) < "12-15" && today.slice(5) > "01-31") {
    await expect(invitation).toHaveCount(0);
    return;
  }
  await expect(invitation).toBeVisible();
  await audit(page);
  await page.getByRole("button", { name: "Don't ask again" }).click();
  await expect(invitation).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Now playing" })).toBeVisible();
  await expect(invitation).toHaveCount(0);
});
