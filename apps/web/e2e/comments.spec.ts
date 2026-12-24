import { expect, test } from "@playwright/test";
import { makeModerator } from "./database";
import { audit, logFinished, openGame, signUp } from "./helpers";

test("a conversation under a review: comment, answer, edit, report, delete", async ({
  browser,
}) => {
  const authorContext = await browser.newContext();
  const author = await authorContext.newPage();
  const authorHandle = await signUp(author, "talked");
  await openGame(author, "hades", "Hades");
  // Unique per run: the local database keeps earlier runs' reviews.
  const text = `Every run felt different, says ${authorHandle}.`;
  await logFinished(author, 5, text);
  const reviewUrl = author.url();
  await expect(author.getByRole("heading", { name: "Comments (0)" })).toBeVisible();

  // Someone else comments.
  const fanContext = await browser.newContext();
  const fan = await fanContext.newPage();
  const fanHandle = await signUp(fan, "chatty");
  await fan.goto(reviewUrl);
  // A failed send keeps the spoiler box as it was (blank text passes the browser, not the server).
  await fan.getByLabel("Your comment", { exact: true }).fill("   ");
  await fan.getByLabel("Contains spoilers").check();
  await fan.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(fan.getByText("Write something first")).toBeVisible();
  await expect(fan.getByLabel("Contains spoilers")).toBeChecked();
  await fan.getByLabel("Contains spoilers").uncheck();
  await fan.getByLabel("Your comment", { exact: true }).fill("Did you try the spear?");
  await fan.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(fan.getByRole("heading", { name: "Comments (1)" })).toBeVisible();
  await expect(
    fan.locator("#comments ol > li").filter({ hasText: "Did you try the spear?" }),
  ).toHaveCount(1);
  // The form is empty again, ready for the next one.
  await expect(fan.getByLabel("Your comment", { exact: true })).toHaveValue("");
  await audit(fan);

  // The author hears about it, and answers.
  await author.goto("/notifications");
  await author
    .getByRole("link", {
      name: new RegExp(`Player ${fanHandle} commented on your review of Hades`),
    })
    .click();
  await expect(author).toHaveURL(/#comments$/);
  await author.getByLabel("Your comment", { exact: true }).fill("Both, eventually!");
  await author.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(author.getByRole("heading", { name: "Comments (2)" })).toBeVisible();
  await expect(author.getByText("review author")).toBeVisible();

  // The commenter hears about the answer, edits their comment and reports nothing of their own.
  await fan.goto("/notifications");
  await expect(
    fan.getByRole("link", { name: /answered in the comments on their review of Hades/ }),
  ).toBeVisible();
  await fan.goto(reviewUrl);
  const mine = fan.locator("#comments ol > li").filter({ hasText: "Did you try the spear?" });
  await mine.getByText("Edit", { exact: true }).click();
  await mine.getByLabel("Edit your comment").fill("Did you try the shield?");
  await mine.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    fan.locator("#comments ol > li").filter({ hasText: "Did you try the shield?" }),
  ).toHaveCount(1);
  await expect(mine.getByText("Report", { exact: true })).toHaveCount(0);

  // Reporting the other comment.
  const theirs = fan.locator("#comments ol > li").filter({ hasText: "Both, eventually!" });
  await theirs.getByText("Report", { exact: true }).click();
  await theirs.getByLabel("Reason").selectOption("other");
  await theirs.getByRole("button", { name: "Send report" }).click();
  await expect(theirs.getByText("Thanks. Your report has been sent.")).toBeVisible();

  // The review's author can remove any comment under it.
  await author.reload();
  const fanComment = author
    .locator("#comments ol > li")
    .filter({ hasText: "Did you try the shield?" });
  author.once("dialog", (dialog) => dialog.accept());
  await fanComment.getByRole("button", { name: "Delete" }).click();
  await expect(author.getByRole("heading", { name: "Comments (1)" })).toBeVisible();
  await audit(author);

  // The review card on the game page counts the comments.
  await author.goto("/games/hades");
  const card = author.getByRole("listitem").filter({ hasText: text });
  await expect(card.getByRole("link", { name: "1 comment" })).toBeVisible();

  // Signed-out readers see the conversation and are asked to sign in.
  const visitor = await browser.newPage();
  await visitor.goto(reviewUrl);
  await expect(
    visitor.locator("#comments ol > li").filter({ hasText: "Both, eventually!" }),
  ).toHaveCount(1);
  await expect(visitor.getByRole("link", { name: "Sign in to comment" })).toBeVisible();

  await authorContext.close();
  await fanContext.close();
});

test("a shelf is liked and talked about: comment, answer, report, hidden by a moderator", async ({
  browser,
}) => {
  // Three players and many pages: well past the default 30 s on a slow runner.
  test.slow();
  const ownerContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  const ownerHandle = await signUp(owner, "curator");
  const title = `Comfort games of ${ownerHandle}`;
  await openGame(owner, "stardew", "Stardew Valley");
  await owner.locator("summary", { hasText: "Add to a shelf" }).click();
  await owner.getByRole("link", { name: "New shelf with Stardew Valley" }).click();
  await owner.getByLabel("Name").fill(title);
  await owner.getByRole("button", { name: "Create shelf" }).click();
  await owner.getByRole("link", { name: "Done" }).click();
  await expect(owner).toHaveURL(/\/shelves\/[0-9a-f-]+$/);
  const shelfUrl = owner.url();
  await expect(owner.getByRole("heading", { name: "Comments (0)" })).toBeVisible();

  const fanContext = await browser.newContext();
  const fan = await fanContext.newPage();
  const fanHandle = await signUp(fan, "browser");
  await fan.goto(shelfUrl);
  const like = fan.getByRole("button", { name: "Like this shelf" });
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await fan.getByLabel("Your comment", { exact: true }).fill("Try A Short Hike next!");
  await fan.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(fan.getByRole("heading", { name: "Comments (1)" })).toBeVisible();
  await expect(fan.getByLabel("Your comment", { exact: true })).toHaveValue("");
  await audit(fan);

  // The shelf's owner hears about it, and answers.
  await owner.goto("/notifications");
  await expect(
    owner.getByRole("link", { name: `Player ${fanHandle} liked your shelf “${title}”` }),
  ).toBeVisible();
  await owner
    .getByRole("link", { name: `Player ${fanHandle} commented on your shelf “${title}”` })
    .click();
  await expect(owner).toHaveURL(/#comments$/);
  await owner.getByLabel("Your comment", { exact: true }).fill("On it, thank you!");
  await owner.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(owner.getByRole("heading", { name: "Comments (2)" })).toBeVisible();
  await expect(owner.getByText("shelf owner")).toBeVisible();
  // The card counts them.
  await owner.goto(`/u/${ownerHandle}/shelves`);
  await expect(owner.getByRole("link", { name: new RegExp(title) })).toContainText(
    "1 like · 2 comments",
  );

  await fan.goto("/notifications");
  await fan
    .getByRole("link", { name: `answered in the comments on their shelf “${title}”` })
    .click();
  const theirs = fan.locator("#comments ol > li").filter({ hasText: "On it, thank you!" });
  await theirs.getByText("Report", { exact: true }).click();
  await theirs.getByLabel("Reason").selectOption("spam");
  await theirs.getByRole("button", { name: "Send report" }).click();
  await expect(theirs.getByText("Thanks. Your report has been sent.")).toBeVisible();

  // A moderator finds it among the reported comments, with the shelf it's under.
  const modContext = await browser.newContext();
  const mod = await modContext.newPage();
  await makeModerator(await signUp(mod, "mod"));
  await mod.goto("/community/moderation");
  const row = mod.locator("main").getByRole("listitem").filter({ hasText: title });
  await expect(row.getByRole("link", { name: `On the shelf “${title}”` })).toBeVisible();
  await row.getByRole("button", { name: "Hide" }).click();
  await expect(row).toHaveCount(0);

  await owner.goto("/notifications");
  await owner
    .getByRole("link", {
      name: `Unread: Moderators hid your comment on the shelf “${title}”. Reason: spam.`,
    })
    .click();
  await owner.getByRole("link", { name: "See where it was" }).click();
  await expect(owner.getByRole("heading", { name: "Comments (1)" })).toBeVisible();

  // Signed-out readers see the rest and are asked to sign in.
  const visitor = await browser.newPage();
  await visitor.goto(shelfUrl);
  await expect(
    visitor.locator("#comments ol > li").filter({ hasText: "Try A Short Hike next!" }),
  ).toHaveCount(1);
  await expect(visitor.getByText("On it, thank you!")).toHaveCount(0);
  await expect(visitor.getByRole("link", { name: "Sign in to comment" })).toBeVisible();
  await expect(visitor.getByRole("link", { name: "Sign in to like this shelf" })).toBeVisible();

  for (const context of [ownerContext, fanContext, modContext]) await context.close();
});
