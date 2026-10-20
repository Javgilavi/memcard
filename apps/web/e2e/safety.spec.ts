import { type Browser, expect, type Page, test } from "@playwright/test";
import { makeModerator } from "./database";
import { audit, logFinished, openGame, signUp } from "./helpers";

async function player(browser: Browser, prefix: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const handle = await signUp(page, prefix);
  return { context, page, handle };
}

/** A shelf page also has its owner's profile above it: each report form sits in its own details. */
async function report(page: Page, summary: string, reason: string) {
  const form = page.locator("details", { has: page.locator("summary", { hasText: summary }) });
  await form.locator("summary").click();
  await form.getByLabel("Reason").selectOption(reason);
  await form.getByRole("button", { name: "Send report" }).click();
  await expect(form.getByText("Thanks. Your report has been sent.")).toBeVisible();
}

/** A moderator: a fresh player made admin in the database, on the moderation page. */
async function moderator(browser: Browser) {
  const mod = await player(browser, "mod");
  await makeModerator(mod.handle);
  await mod.page.goto("/community/moderation");
  return mod;
}

const reportRow = (page: Page, text: string) =>
  page.locator(".community-report-list > li").filter({ hasText: text });

test("reported review and profile: a moderator acts and the writer is told why", async ({
  browser,
}) => {
  // Several players, a moderator and many pages: well past the default 30 s on a slow runner.
  test.slow();
  const writer = await player(browser, "rude");
  // Unique per run: the local database keeps earlier runs' reviews and reports.
  const text = `A needlessly unkind review by ${writer.handle}.`;
  await openGame(writer.page, "hades", "Hades");
  await logFinished(writer.page, 2, text);
  const reviewUrl = writer.page.url();
  // Nothing to report on your own review.
  await expect(writer.page.locator("summary", { hasText: "Report review" })).toHaveCount(0);

  const reporter = await player(browser, "tattle");
  await reporter.page.goto(reviewUrl);
  await report(reporter.page, "Report review", "harassment");
  await audit(reporter.page);
  await reporter.page.goto(`/u/${writer.handle}`);
  await report(reporter.page, "Report profile", "other");

  const mod = await moderator(browser);
  const reviewReport = reportRow(mod.page, text);
  await expect(reviewReport).toContainText("Harassment");
  await audit(mod.page);
  await reviewReport.getByRole("button", { name: "Hide review" }).click();
  await expect(reviewReport).toHaveCount(0);
  const profileReport = reportRow(mod.page, `@${writer.handle}'s profile`);
  await profileReport.getByRole("button", { name: "Reset name, bio and picture" }).click();
  await expect(profileReport).toHaveCount(0);

  // The writer is told what was hidden and why.
  await writer.page.goto("/notifications");
  await expect(
    writer.page.getByRole("link", {
      name: "Unread: Moderators hid your review of Hades. Reason: harassment.",
    }),
  ).toBeVisible();
  await expect(
    writer.page.getByRole("link", {
      name: "Unread: Moderators reset your profile's name, bio and picture. Reason: it breaks the community guidelines.",
    }),
  ).toBeVisible();
  await audit(writer.page);

  // Only the writer still sees that the review exists, marked hidden.
  await writer.page.goto(reviewUrl);
  await expect(writer.page.getByText(/Moderators hid this review/)).toBeVisible();
  await expect(writer.page.getByText(text)).toHaveCount(0);
  await reporter.page.goto(reviewUrl);
  await expect(reporter.page.getByText(text)).toHaveCount(0);
  // The profile is back to its handle as the name.
  await reporter.page.goto(`/u/${writer.handle}`);
  await expect(reporter.page.getByRole("heading", { level: 1, name: writer.handle })).toBeVisible();

  for (const p of [writer, reporter, mod]) await p.context.close();
});

test("reported shelf: hidden from everyone but its owner, who is told why", async ({ browser }) => {
  const owner = await player(browser, "shelver");
  const title = `Rude shelf ${owner.handle}`;
  await openGame(owner.page, "hades", "Hades");
  await owner.page.locator("summary", { hasText: "Add to a shelf" }).click();
  await owner.page.getByRole("link", { name: "New shelf with Hades" }).click();
  await owner.page.getByLabel("Name").fill(title);
  await owner.page.getByRole("button", { name: "Create shelf" }).click();
  await owner.page.getByRole("link", { name: "Done" }).click();
  await expect(owner.page).toHaveURL(/\/shelves\/[0-9a-f-]+$/);
  const shelfUrl = owner.page.url();
  await expect(owner.page.locator("summary", { hasText: "Report shelf" })).toHaveCount(0);

  const reporter = await player(browser, "tattle");
  await reporter.page.goto(shelfUrl);
  await report(reporter.page, "Report shelf", "spam");
  await audit(reporter.page);

  const mod = await moderator(browser);
  const row = reportRow(mod.page, title);
  await row.getByRole("button", { name: "Hide shelf" }).click();
  await expect(row).toHaveCount(0);

  await owner.page.goto("/notifications");
  await expect(
    owner.page.getByRole("link", {
      name: `Unread: Moderators hid your shelf “${title}”. Reason: spam.`,
    }),
  ).toBeVisible();
  await owner.page.goto(shelfUrl);
  await expect(owner.page.getByText(/Moderators hid this shelf/)).toBeVisible();
  await audit(owner.page);
  await reporter.page.goto(shelfUrl);
  await expect(reporter.page.getByRole("heading", { name: title })).toHaveCount(0);

  for (const p of [owner, reporter, mod]) await p.context.close();
});

test("blocking: no follows, likes or comments either way, and listed in settings", async ({
  browser,
}) => {
  // Several players, a moderator and many pages: well past the default 30 s on a slow runner.
  test.slow();
  const me = await player(browser, "blocker");
  const them = await player(browser, "pest");
  const text = `A thoughtful review by ${me.handle}.`;
  await openGame(me.page, "celeste", "Celeste");
  await logFinished(me.page, 5, text);
  const reviewUrl = me.page.url();

  // They follow me; then I block them.
  await them.page.goto(`/u/${me.handle}`);
  await them.page.getByRole("button", { name: "Follow" }).click();
  await expect(them.page.getByRole("button", { name: "Following" })).toBeVisible();

  await me.page.goto(`/u/${them.handle}`);
  me.page.once("dialog", (dialog) => dialog.accept());
  await me.page.getByRole("button", { name: "Block", exact: true }).click();
  await expect(me.page.getByText(`You blocked Player ${them.handle}.`)).toBeVisible();
  await expect(me.page.getByText(/You blocked this player/)).toBeVisible();
  await expect(me.page.getByRole("button", { name: "Follow" })).toHaveCount(0);
  await expect(me.page.getByRole("button", { name: "Unblock" })).toBeVisible();
  await audit(me.page);

  // Their follow is gone, and they can't like or comment on my review; they aren't told why.
  await them.page.goto(`/u/${me.handle}`);
  await expect(them.page.getByRole("button", { name: "Follow" })).toBeVisible();
  await expect(them.page.getByText(/You blocked/)).toHaveCount(0);
  await them.page.goto(reviewUrl);
  await expect(them.page.getByRole("button", { name: /^Like .*'s review$/ })).toHaveCount(0);
  await expect(them.page.getByText("You can't like or comment on this review.")).toBeVisible();
  await expect(them.page.getByLabel("Your comment", { exact: true })).toHaveCount(0);
  await audit(them.page);
  // Nor see it among the game's reviews.
  await them.page.goto("/games/celeste");
  await expect(them.page.getByText(text)).toHaveCount(0);

  // Settings lists who I blocked; unblocking takes them off.
  await me.page.goto("/settings");
  const blocked = me.page.locator("#blocked");
  await expect(blocked.getByRole("link", { name: `Player ${them.handle}` })).toBeVisible();
  await audit(me.page);
  await blocked.getByRole("button", { name: `Unblock Player ${them.handle}` }).click();
  await expect(blocked.getByText("You haven't blocked anyone.")).toBeVisible();

  await them.page.goto("/games/celeste");
  await expect(them.page.getByText(text)).toBeVisible();

  for (const p of [me, them]) await p.context.close();
});
