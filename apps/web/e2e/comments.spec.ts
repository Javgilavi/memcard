import { expect, test } from "@playwright/test";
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
