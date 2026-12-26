import { expect, type Locator, type Page, test } from "@playwright/test";
import { audit, openGame, settle, signUp } from "./helpers";

const NO_CONNECTION = "memcard can't be reached.";

/** What the next thing that's sent gets after the site changed, if it changed what it's sent to. */
const siteChanges = (page: Page) =>
  page.route(
    (url) => url.pathname.startsWith("/community"),
    (route, request) =>
      request.method() === "POST"
        ? route.fulfill({ status: 404, headers: { "x-nextjs-action-not-found": "1" } })
        : route.fallback(),
  );

test("a play that can't be saved loses nothing: a wrong date, then no connection", async ({
  page,
  context,
}) => {
  await signUp(page, "keep");
  await openGame(page, "hades", "Hades");
  await page.getByRole("button", { name: "Save a play" }).click();
  await settle(page);
  const dialog = page.getByRole("dialog");
  const review = "Forty runs in, and every one of them told me something new.";
  await dialog.getByText("Dropped", { exact: true }).click();
  await dialog.locator('[data-block="4"]').click({ position: { x: 30, y: 18 } });
  await dialog.getByLabel("Started").fill("2026-12-20");
  await dialog.getByLabel("Finished", { exact: true }).last().fill("2026-12-10");
  const platform = dialog.getByLabel("Platform");
  await platform.selectOption({ index: 1 });
  const chosen = await platform.inputValue();
  await dialog.getByLabel("Replay").check();
  await dialog.getByLabel("Review").fill(review);
  await dialog.getByLabel("Contains spoilers").check();

  async function everythingIsThere() {
    await expect(dialog.getByRole("radio", { name: "Dropped" })).toBeChecked();
    await expect(dialog.getByRole("slider", { name: "Rating" })).toHaveAttribute(
      "aria-valuenow",
      "8",
    );
    await expect(dialog.getByLabel("Started")).toHaveValue("2026-12-20");
    await expect(platform).toHaveValue(chosen);
    await expect(dialog.getByLabel("Replay")).toBeChecked();
    await expect(dialog.getByLabel("Review")).toHaveValue(review);
    await expect(dialog.getByLabel("Contains spoilers")).toBeChecked();
  }

  const save = dialog.getByRole("button", { name: "Save", exact: true });
  await save.click();
  await expect(dialog.getByRole("alert")).toHaveText("Finish date is before the start date");
  await everythingIsThere();
  await audit(page);

  await dialog.getByLabel("Finished", { exact: true }).last().fill("2026-12-21");
  await context.setOffline(true);
  await save.click();
  await expect(dialog.getByRole("alert")).toContainText(NO_CONNECTION);
  await everythingIsThere();
  await expect(dialog.getByLabel("Finished", { exact: true }).last()).toHaveValue("2026-12-21");

  await context.setOffline(false);
  await save.click();
  await expect(page).toHaveURL(/\/saves\//);
  await expect(page.getByText(review)).toBeVisible();
  await expect(page.getByRole("img", { name: "4 out of 5 blocks" })).toBeVisible();
});

test("a discussion waits out a lost connection, and a site that changed meanwhile", async ({
  page,
  context,
}) => {
  await signUp(page, "wait");
  await page.goto("/community/new");
  await page.getByLabel("Choose a game").fill("Hades");
  await page
    .getByRole("list", { name: "Choose a game" })
    .getByRole("button", { name: "Hades" })
    .first()
    .click();
  const title = "How I got every ending without a guide";
  const body = "It took me a whole winter, so here is what I wish somebody had told me first.";
  await page.locator("label", { hasText: "Guide" }).click();
  await page.getByLabel("Topic").selectOption("tips");
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Your post").fill(body);

  async function everythingIsThere() {
    await expect(page.getByRole("radio", { name: "Guide" })).toBeChecked();
    await expect(page.getByLabel("Topic")).toHaveValue("tips");
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue(title);
    await expect(page.getByLabel("Your post")).toHaveValue(body);
  }

  const publish = page.getByRole("button", { name: /Publish discussion/ });
  const problem = page.getByRole("main").getByRole("alert");
  await context.setOffline(true);
  await publish.click();
  await expect(problem).toContainText(NO_CONNECTION);
  await everythingIsThere();
  await context.setOffline(false);

  await siteChanges(page);
  await publish.click();
  await expect(problem).toContainText("memcard was updated while this page was open.");
  await everythingIsThere();
  await page.unrouteAll();

  await publish.click();
  await expect(page).toHaveURL(/\/community\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();

  // An answer: gone from its field only once it's under the discussion.
  const answer = page.getByLabel("Join the conversation");
  await answer.fill("One more thing: talk to everybody after each run.");
  await context.setOffline(true);
  await page.getByRole("button", { name: /Post reply/ }).click();
  await expect(problem).toContainText(NO_CONNECTION);
  await expect(answer).toHaveValue("One more thing: talk to everybody after each run.");
  await context.setOffline(false);
  await page.getByRole("button", { name: /Post reply/ }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "One more thing: talk to everybody" }),
  ).toBeVisible();
  await expect(answer).toHaveValue("");
});

test("a profile whose handle is taken keeps the rest of what was changed", async ({ page }) => {
  const taken = await signUp(page, "first");
  await page.context().clearCookies();
  const handle = await signUp(page, "second");
  await page.goto("/settings");
  const fields: [Locator, string][] = [
    [page.getByLabel("Display name"), "Somebody new"],
    [page.getByLabel("Handle"), taken],
    [page.getByLabel("Bio"), "I finish one game a year, and it's a long one."],
  ];
  for (const [field, value] of fields) await field.fill(value);
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  for (const [field, value] of fields) await expect(field).toHaveValue(value);

  await page.getByLabel("Handle").fill(handle);
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Display name")).toHaveValue("Somebody new");
  await expect(page.getByLabel("Bio")).toHaveValue(fields[2]?.[1] ?? "");
});

test("signing in without a connection says so, and can be tried again", async ({
  page,
  context,
}) => {
  const handle = await signUp(page, "tunnel");
  await context.clearCookies();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  const signIn = page.getByRole("main").getByRole("button", { name: "Sign in", exact: true });
  await context.setOffline(true);
  await signIn.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(NO_CONNECTION);
  await context.setOffline(false);
  await signIn.click();
  await expect(page.locator('a[href="/log"]:visible').first()).toBeVisible();
});

const KEPT = "We kept what you were writing.";

test("a review that's half written is there after a reload, until it's saved or started over", async ({
  page,
}) => {
  await signUp(page, "draft");
  await openGame(page, "celeste", "Celeste");
  const dialog = page.getByRole("dialog");
  const review = dialog.getByLabel("Review");
  const blocks = dialog.getByRole("slider", { name: "Rating" });
  await page.getByRole("button", { name: "Save a play" }).click();
  await expect(dialog.getByText(KEPT)).toHaveCount(0);
  await dialog.getByText("Playing", { exact: true }).click();
  await dialog.locator('[data-block="5"]').click({ position: { x: 5, y: 18 } });
  await dialog.getByLabel("Started").fill("2026-12-20");
  await review.fill("The mountain is the easy part.");
  // Said after the last thing they wrote, and by something that isn't a field.
  await dialog.locator('[data-block="4"]').click({ position: { x: 5, y: 18 } });

  await page.reload();
  // The page says so before they go looking for it.
  await page.getByRole("button", { name: "Go on with your review" }).click();
  await expect(dialog.getByText(KEPT)).toBeVisible();
  await expect(review).toHaveValue("The mountain is the easy part.");
  await expect(dialog.getByRole("radio", { name: "Playing" })).toBeChecked();
  await expect(blocks).toHaveAttribute("aria-valuenow", "7");
  await expect(dialog.getByLabel("Started")).toHaveValue("2026-12-20");
  await expect(dialog.getByLabel("Finished", { exact: true }).last()).toHaveValue("");
  await audit(page);

  // Another game has nothing kept, and going around the site loses nothing.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.goto("/games/hades");
  await expect(page.getByRole("button", { name: "Save a play" })).toBeVisible();
  await page.goBack();

  await page.getByRole("button", { name: "Go on with your review" }).click();
  await dialog.getByRole("button", { name: "Start over" }).click();
  await expect(review).toHaveValue("");
  await expect(review).toBeFocused();
  await expect(dialog.getByRole("radio", { name: "Finished" })).toBeChecked();
  await expect(blocks).toHaveAttribute("aria-valuenow", "0");
  await expect(dialog.getByText(KEPT)).toHaveCount(0);

  await review.fill("Second try: the mountain is you.");
  await page.reload();
  await page.getByRole("button", { name: "Go on with your review" }).click();
  await expect(review).toHaveValue("Second try: the mountain is you.");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/saves\//);
  await expect(page.getByText("Second try: the mountain is you.")).toBeVisible();

  // Saved: nothing is left to go on with. The same when it's edited.
  await page.goto("/games/celeste");
  await settle(page);
  await expect(page.getByRole("button", { name: "Save a play" })).toBeVisible();
  await page.goBack();
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Review").fill("Third try: I was wrong twice.");
  await page.reload();
  await expect(page.getByText(KEPT)).toBeVisible();
  await expect(page.getByLabel("Review")).toHaveValue("Third try: I was wrong twice.");
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByLabel("Review")).toHaveValue("Second try: the mountain is you.");
});

test("a discussion and an answer outlive the page, and even the session", async ({
  page,
  context,
}) => {
  const handle = await signUp(page, "session");
  await page.goto("/community/new");
  await page.getByLabel("Choose a game").fill("Celeste");
  await page
    .getByRole("list", { name: "Choose a game" })
    .getByRole("button", { name: "Celeste" })
    .first()
    .click();
  await page.locator("label", { hasText: "Discovery" }).click();
  await page.getByLabel("Title", { exact: true }).fill("The first strawberry isn't the first");
  await page.getByLabel("Your post").fill("There is one to the left of where you start. Go look.");
  await page.reload();
  await expect(page.getByText(KEPT)).toBeVisible();
  await expect(page.getByLabel("Choose a game")).toHaveValue("Celeste");
  await expect(page.getByRole("radio", { name: "Discovery" })).toBeChecked();
  await audit(page);
  await page.getByRole("button", { name: /Publish discussion/ }).click();
  await expect(page).toHaveURL(/\/community\/[0-9a-f-]{36}$/);

  // The session ends while they answer: they sign in, and come back to what they wrote.
  const answer = page.getByLabel("Join the conversation");
  await answer.fill("Found it, thank you!");
  await context.clearCookies();
  await page.getByRole("button", { name: /Post reply/ }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("main").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText(KEPT)).toBeVisible();
  await expect(answer).toHaveValue("Found it, thank you!");
  await page.getByRole("button", { name: /Post reply/ }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Found it" })).toBeVisible();
  await expect(answer).toHaveValue("");
  await expect(page.getByText(KEPT)).toHaveCount(0);
});

test("signing out forgets what was being written", async ({ page }) => {
  await signUp(page, "shared");
  await openGame(page, "hades", "Hades");
  await page.getByRole("button", { name: "Save a play" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Review").fill("Nobody else should read this.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  // Still there, though the dialog is closed.
  await expect(page.getByRole("button", { name: "Go on with your review" })).toBeVisible();
  await page.goto("/settings/account");
  await page.locator("button:visible", { hasText: "Sign out" }).first().click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain("Nobody");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Nobody");
});
