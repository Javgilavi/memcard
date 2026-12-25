import { expect, test } from "@playwright/test";
import { haveGames, playOnSteam, startedPlaying } from "./database";
import { audit, signUp } from "./helpers";

test("start the clock, take notes, stop: a session with its hours", async ({ page, browser }) => {
  const handle = await signUp(page, "play");
  await page.goto("/games/celeste");
  await page.getByRole("button", { name: "I'm playing now" }).click();
  await expect(page).toHaveURL(/\/playing$/);
  await expect(page.getByRole("heading", { level: 1, name: "Celeste" })).toBeVisible();
  // It ticks.
  const clock = page.getByRole("timer", { name: "Time played" });
  await expect(clock).toHaveText("0:00:02");
  await audit(page);

  // Every other page says so, and takes them back.
  const strip = page.getByRole("link", { name: "Playing Celeste" });
  await expect(strip).toHaveCount(0);
  await page.getByRole("heading", { level: 1 }).getByRole("link").click();
  await expect(page).toHaveURL(/\/games\/celeste$/);
  await expect(strip).toContainText(/0:00:\d\d$/);
  await audit(page);
  // The game's own page doesn't offer what's already running.
  await expect(page.getByRole("button", { name: "I'm playing now" })).toHaveCount(0);

  await startedPlaying(handle, "celeste", 83);
  await page.reload();
  await strip.click();
  await expect(clock).toHaveText(/^1:23:\d\d$/);
  // Phones forget pages while somebody plays: the note is still there.
  await page.getByLabel("Note").fill("Past the mirror temple");
  await page.reload();
  await expect(page.getByLabel("Note")).toHaveValue("Past the mirror temple");

  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText("How long did you play?").last()).toBeFocused();
  await expect(page.getByLabel("Hours", { exact: true })).toHaveValue("1");
  await expect(page.getByLabel("Minutes", { exact: true })).toHaveValue("23");
  await audit(page);
  await page.getByRole("button", { name: "Save session" }).click();
  await expect(page.getByRole("heading", { name: "1h 23m played" })).toBeFocused();
  await expect(page.getByText("This session of Celeste is in your diary.")).toBeVisible();
  await audit(page);
  await page.getByRole("link", { name: "See the playthrough" }).click();
  await expect(page).toHaveURL(/\/saves\//);
  await expect(strip).toHaveCount(0);
  await expect(page.getByText("Past the mirror temple")).toBeVisible();
  await expect(page.getByText("1h 23m", { exact: true }).first()).toBeVisible();

  // When it was is only for them.
  await page.goto(`/u/${handle}/diary?view=sessions`);
  await expect(page.getByText(/^~\d\d:\d\d–\d\d:\d\d$/)).toBeVisible();
  const visitorContext = await browser.newContext();
  const visitor = await visitorContext.newPage();
  await visitor.goto(`/u/${handle}/diary?view=sessions`);
  await expect(visitor.getByText("1h 23m").first()).toBeVisible();
  await expect(visitor.getByText(/~\d\d:\d\d/)).toHaveCount(0);
  expect(await visitor.content()).not.toMatch(/(startedAt|endedAt)\\?":\\?"\$?D?\d{4}/);
  // And the clock is for those signed in.
  await visitor.goto("/playing");
  await expect(visitor).toHaveURL(/\/sign-in\?next=%2Fplaying$/);
  await visitorContext.close();
});

test("one game at a time, none that Steam tells us about, and a clock nobody stopped", async ({
  page,
}) => {
  const handle = await signUp(page, "play");
  await playOnSteam(handle, "hades", 50);
  await haveGames(handle, { hades: "playing", celeste: "playing" });
  await page.goto("/");
  const start = page.getByRole("button", { name: "I'm playing Celeste now" });
  await expect(start).toBeVisible();
  await expect(page.getByRole("button", { name: "I'm playing Hades now" })).toHaveCount(0);
  await page.goto("/games/hades");
  await expect(page.getByRole("link", { name: "+ Log a session" })).toBeVisible();
  await expect(page.getByRole("button", { name: "I'm playing now" })).toHaveCount(0);

  // The clock's page has the others, and says no to that one with a reason.
  await page.goto("/playing");
  await expect(page.getByRole("heading", { level: 1, name: "About to play?" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("button", { name: "Hades" })).toHaveCount(0);
  await audit(page);
  await page.getByRole("combobox", { name: "Start the clock on another game" }).fill("hades");
  await page
    .getByRole("option", { name: /^Hades/ })
    .first()
    .click();
  await expect(
    page.getByText("Your connected account already tells us when you play Hades"),
  ).toBeVisible();

  await page.goto("/");
  await start.click();
  await expect(page).toHaveURL(/\/playing$/);
  await expect(page.getByRole("timer")).toBeVisible();

  // Nine hours later.
  await startedPlaying(handle, "celeste", 9 * 60);
  await page.goto("/");
  await expect(start).toHaveCount(0);
  await page.getByRole("link", { name: "Still playing Celeste?" }).click();
  await expect(page.getByText("The clock has been running for 9 hours.")).toBeVisible();
  await expect(page.getByLabel("Hours", { exact: true })).toHaveValue("");
  await audit(page);
  await page.getByRole("button", { name: "Save session" }).click();
  const howLong = page.getByText("Say how long you played");
  await expect(howLong.first()).toBeVisible();
  await page.getByRole("button", { name: "Keep playing" }).click();
  await expect(page.getByRole("timer")).toHaveText(/^9:00:\d\d$/);

  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Throw it away" }).click();
  await expect(page.getByText("Nothing was saved")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "About to play?" })).toBeVisible();
  // Another one, from the list: what went wrong with the last isn't about this one.
  await page.getByRole("main").getByRole("button", { name: "Celeste" }).click();
  await expect(page.getByRole("timer")).toHaveText(/^0:00:\d\d$/);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByLabel("Minutes", { exact: true })).toHaveValue("1");
  await expect(howLong).toHaveCount(0);
  await page.getByRole("button", { name: "Throw it away" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "About to play?" })).toBeVisible();

  // Or from the page to log a session.
  await page.goto("/log");
  await page.getByRole("button", { name: /^Celeste/ }).click();
  await page.getByRole("button", { name: "Playing it right now? Start the clock" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
});

test("friends see what somebody is playing, unless they'd rather not", async ({
  page,
  browser,
}) => {
  const ana = await signUp(page, "ana");
  const friendContext = await browser.newContext();
  const friend = await friendContext.newPage();
  const luis = await signUp(friend, "luis");
  await friend.goto(`/u/${ana}`);
  await friend.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(friend.getByRole("button", { name: "Following", exact: true })).toBeVisible();

  await page.goto("/games/celeste");
  await page.getByRole("button", { name: "I'm playing now" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  // Ana doesn't follow Luis: that it's in her library is all he sees.
  const card = friend.getByRole("listitem").filter({ hasText: `Player ${ana}` });
  await friend.goto("/people");
  await expect(card.first()).toBeVisible();
  await expect(friend.getByText("Playing right now")).toHaveCount(0);

  await page.goto(`/u/${luis}`);
  await page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(page.getByRole("button", { name: "Following", exact: true })).toBeVisible();
  await friend.reload();
  await expect(card.getByText("Playing right now")).toBeVisible();
  await audit(friend);
  await friend.goto(`/u/${ana}`);
  await expect(friend.getByRole("link", { name: "Playing Celeste right now" })).toBeVisible();
  await audit(friend);

  await page.goto("/playing");
  const seen = page.getByRole("checkbox", { name: "The people you follow can see it" });
  await expect(seen).toBeChecked();
  await seen.uncheck();
  await expect(async () => {
    await friend.reload();
    await expect(friend.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(friend.getByText("Playing Celeste right now")).toHaveCount(0);
  }).toPass();
  await page.reload();
  await expect(seen).not.toBeChecked();
  await friendContext.close();
});
