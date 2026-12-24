import { type Browser, expect, type Page, test } from "@playwright/test";
import { makeModerator } from "./database";
import { audit, logFinished, openGame, runDailyEmails, signUp } from "./helpers";
import { latestEmailTo } from "./outbox";

async function player(browser: Browser, prefix: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const handle = await signUp(page, prefix);
  return { context, page, handle };
}

async function moderator(browser: Browser) {
  const mod = await player(browser, "mod");
  await makeModerator(mod.handle);
  return mod;
}

/** A row of the moderation page or of a player's record. */
const row = (page: Page, text: string) =>
  page.locator("main").getByRole("listitem").filter({ hasText: text });

test("an appeal: a hidden review comes back when moderators change their mind", async ({
  browser,
  request,
}) => {
  // Several players, a moderator and many pages: well past the default 30 s on a slow runner.
  test.slow();
  const writer = await player(browser, "wry");
  const text = `Tough love for this one, says ${writer.handle}.`;
  await openGame(writer.page, "hades", "Hades");
  await logFinished(writer.page, 2, text);
  const reviewUrl = writer.page.url();
  const reader = await player(browser, "tattle");
  await reader.page.goto(reviewUrl);
  await reader.page.locator("summary", { hasText: "Report review" }).click();
  await reader.page.getByRole("button", { name: "Send report" }).click();
  await expect(reader.page.getByText("Thanks. Moderators will look at it")).toBeVisible();

  // The daily email tells a moderator that something waits, so does the bell, and the inbox says where.
  const mod = await moderator(browser);
  expect((await runDailyEmails(request)).ok()).toBe(true);
  const address = `${mod.handle}@example.test`;
  await expect
    .poll(async () => (await latestEmailTo(address)).subject)
    .toMatch(/^\d+ reports? (and|or) appeals? (are|is) waiting$/);
  expect((await latestEmailTo(address)).text).toContain("/community/moderation");
  await mod.page.goto("/notifications");
  await expect(
    mod.page.getByRole("link", { name: /^Notifications, \d\+? waiting for you$/ }),
  ).toBeVisible();
  await audit(mod.page);
  await mod.page.getByRole("link", { name: "Review", exact: true }).click();
  await row(mod.page, text).getByRole("button", { name: "Hide review" }).click();
  await expect(row(mod.page, text)).toHaveCount(0);

  // Whoever reported it hears that it's gone.
  await reader.page.goto("/notifications");
  await audit(reader.page);
  await reader.page
    .getByRole("link", { name: "Unread: Moderators hid the review of Hades you reported." })
    .click();
  await expect(
    reader.page.getByRole("heading", { level: 1, name: "About your report" }),
  ).toBeVisible();
  await expect(reader.page.getByRole("link", { name: "See what you reported" })).toHaveCount(0);
  await audit(reader.page);

  // The writer reads why, and appeals once.
  await writer.page.goto("/notifications");
  await writer.page
    .getByRole("link", { name: "Unread: Moderators hid your review of Hades. Reason: spam." })
    .click();
  await expect(
    writer.page.getByRole("heading", { level: 1, name: "A decision by the moderators" }),
  ).toBeVisible();
  await audit(writer.page);
  const appeal = `It isn't an ad, only my opinion (${writer.handle}).`;
  await writer.page.getByLabel("Why it should change").fill(appeal);
  await writer.page.getByRole("button", { name: "Ask for another look" }).click();
  await expect(
    writer.page.getByRole("heading", { name: "Waiting for another look" }),
  ).toBeVisible();
  await expect(writer.page.getByText(appeal)).toBeVisible();
  await expect(writer.page.getByLabel("Why it should change")).toHaveCount(0);

  // The moderator reads both sides and takes the decision back, with a few words.
  await mod.page.goto("/community/moderation");
  const asked = row(mod.page, appeal);
  await expect(asked).toContainText(text);
  await expect(asked).toContainText(`Decided by @${mod.handle}`);
  await audit(mod.page);
  await asked.getByLabel(`Answer to @${writer.handle} (optional)`).fill("You're right, sorry.");
  await asked.getByRole("button", { name: "Take it back" }).click();
  await expect(asked).toHaveCount(0);

  // The reader hears of that too, and can go and see it.
  await reader.page.goto("/notifications");
  await reader.page
    .getByRole("link", {
      name: "Unread: Moderators had hidden the review of Hades you reported, and took that back.",
    })
    .click();
  await expect(reader.page.getByRole("heading", { name: "Think it's wrong?" })).toBeVisible();
  await audit(reader.page);
  await reader.page.getByRole("link", { name: "See what you reported" }).click();
  await expect(reader.page.getByText(text)).toBeVisible();
  await writer.page.goto("/notifications");
  await writer.page
    .getByRole("link", { name: "Unread: Moderators took back a decision about you." })
    .click();
  await expect(
    writer.page.getByRole("heading", { name: "The decision was taken back" }),
  ).toBeVisible();
  await expect(writer.page.getByText("You're right, sorry.")).toBeVisible();
  await audit(writer.page);
  // Nobody else's to read.
  const decision = writer.page.url();
  await reader.page.goto(decision);
  await expect(reader.page.getByText("You're right, sorry.")).toHaveCount(0);

  for (const p of [writer, reader, mod]) await p.context.close();
});

test("a suspension: the diary goes on, nothing public does, until a moderator lifts it", async ({
  browser,
}) => {
  test.slow();
  const pest = await player(browser, "pest");
  const other = await player(browser, "calm");
  const text = `A calm review by ${other.handle}.`;
  await openGame(other.page, "celeste", "Celeste");
  await logFinished(other.page, 4, text);
  const reviewUrl = other.page.url();

  // From the player's profile to their record.
  const mod = await moderator(browser);
  await mod.page.goto(`/u/${pest.handle}`);
  await mod.page.getByRole("link", { name: "Moderation record" }).click();
  await expect(
    mod.page.getByRole("heading", { level: 1, name: `@${pest.handle}'s record` }),
  ).toBeVisible();
  await audit(mod.page);
  await mod.page.getByLabel("Reason").selectOption("harassment");
  await mod.page.getByLabel("For how long").selectOption("7");
  await mod.page.getByLabel("Note for the player (optional)").fill("Leave the others alone.");
  await mod.page.getByRole("button", { name: `Suspend @${pest.handle}` }).click();
  await expect(row(mod.page, `@${pest.handle}'s account`)).toContainText("In force");
  await audit(mod.page);

  // The player is told on every page, and the page of the decision says why.
  await pest.page.goto("/games/hades");
  const banner = pest.page.getByRole("region", { name: /^Your account is suspended until / });
  await expect(banner).toBeVisible();
  await audit(pest.page);
  // They can still log a game, but not review it.
  await pest.page.getByRole("button", { name: "Save a play" }).click();
  const dialog = pest.page.getByRole("dialog");
  await expect(
    dialog.getByText("Your account is suspended, so a review has to wait."),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(pest.page).toHaveURL(/\/saves\//);
  // Nor write to anyone.
  await pest.page.goto(reviewUrl);
  await pest.page.getByLabel("Your comment", { exact: true }).fill("Nobody asked you.");
  await pest.page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(pest.page.getByRole("alert").getByText(/^Your account is suspended/)).toBeVisible();

  await banner.getByRole("link", { name: "Why, and how to appeal" }).click();
  await expect(pest.page.getByText("Leave the others alone.")).toBeVisible();
  await expect(
    pest.page.getByText(/^Moderators suspended your account until .* harassment\.$/),
  ).toBeVisible();
  await audit(pest.page);

  // Lifted: everything works again.
  await mod.page.goto("/community/moderation");
  const suspended = row(mod.page, `@${pest.handle}`);
  await audit(mod.page);
  await suspended.getByRole("button", { name: "Lift the suspension" }).click();
  await expect(suspended).toHaveCount(0);
  await pest.page.goto(reviewUrl);
  await expect(pest.page.getByText(/^Your account is suspended/)).toHaveCount(0);
  await pest.page.getByLabel("Your comment", { exact: true }).fill("Lovely review.");
  await pest.page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(
    pest.page.locator("#comments li").filter({ hasText: "Lovely review." }),
  ).toBeVisible();

  for (const p of [pest, other, mod]) await p.context.close();
});

test("something illegal: both sides say why, and whoever reported it hears back", async ({
  browser,
}) => {
  test.slow();
  const writer = await player(browser, "shady");
  const title = `Where to get it for nothing, by ${writer.handle}`;
  await writer.page.goto("/community/new?game=hades");
  await writer.page.getByLabel("Title", { exact: true }).fill(title);
  await writer.page.getByLabel("Your post").fill("This link has a cracked copy of the whole game.");
  await writer.page.getByRole("button", { name: "Publish discussion" }).click();
  await expect(writer.page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const threadUrl = writer.page.url();

  // "It's illegal" alone isn't enough; what they chose stays.
  const reader = await player(browser, "tattle");
  await reader.page.goto(threadUrl);
  await reader.page.locator("summary", { hasText: "Report" }).click();
  await reader.page.getByLabel("Reason").selectOption("illegal");
  await reader.page.getByRole("button", { name: "Send report" }).click();
  await expect(reader.page.locator("main").getByRole("alert")).toHaveText(
    "Tell us why it's illegal",
  );
  await expect(reader.page.getByLabel("Reason")).toHaveValue("illegal");
  await audit(reader.page);
  const why = `It links to a pirated copy (${reader.handle}).`;
  await reader.page.getByLabel("Why is it illegal?").fill(why);
  await reader.page.getByRole("button", { name: "Send report" }).click();
  await expect(reader.page.getByText("Thanks. Moderators will look at it")).toBeVisible();

  // Nor is it for whoever wrote it.
  const mod = await moderator(browser);
  await mod.page.goto("/community/moderation");
  const reported = row(mod.page, title);
  await expect(reported).toContainText("Something illegal");
  await expect(reported).toContainText(why);
  await reported.getByRole("button", { name: "Hide content" }).click();
  await expect(reported.getByRole("alert")).toHaveText(/^Say which law it breaks and why/);
  await audit(mod.page);
  const law = "Copyright law: it links to a copy nobody paid for.";
  await reported.getByLabel(/^If you hide it: which law it breaks/).fill(law);
  await reported.getByRole("button", { name: "Hide content" }).click();
  await expect(reported).toHaveCount(0);

  await writer.page.goto("/notifications");
  await writer.page
    .getByRole("link", {
      name: `Unread: Moderators hid your discussion “${title}”. Reason: it breaks the law.`,
    })
    .click();
  await expect(writer.page.getByText(law)).toBeVisible();
  await expect(writer.page.getByText(why)).toHaveCount(0);
  await reader.page.goto("/notifications");
  await expect(
    reader.page.getByRole("link", {
      name: `Unread: Moderators hid the discussion “${title}” you reported.`,
    }),
  ).toBeVisible();
  await reader.page.goto(threadUrl);
  await expect(reader.page.getByRole("heading", { level: 1, name: title })).toHaveCount(0);

  for (const p of [writer, reader, mod]) await p.context.close();
});
