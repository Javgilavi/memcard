import { expect, test } from "@playwright/test";
import { audit, logFinished, openGame, signUp } from "./helpers";

test("liking a review and following someone lands in their inbox", async ({ browser }) => {
  const authorContext = await browser.newContext();
  const author = await authorContext.newPage();
  const authorHandle = await signUp(author, "liked");
  await openGame(author, "celeste", "Celeste");
  // Unique per run: the local database keeps earlier runs' reviews.
  const text = `One strawberry at a time, says ${authorHandle}.`;
  await logFinished(author, 5, text);
  // Authors see the count on their own review, never a button.
  await expect(author.getByRole("button", { name: /^Like .*'s review$/ })).toHaveCount(0);

  const fanContext = await browser.newContext();
  const fan = await fanContext.newPage();
  await signUp(fan, "fan");
  await fan.goto("/games/celeste");
  const review = fan.getByRole("listitem").filter({ hasText: text });
  // A toggle with a fixed name; the count is read out next to it.
  const like = review.getByRole("button", { name: `Like Player ${authorHandle}'s review` });
  await expect(like).toHaveAttribute("aria-pressed", "false");
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(review.getByText("1 like", { exact: true })).toBeAttached();
  // It stuck: still liked after a reload.
  await fan.reload();
  await expect(like).toHaveAttribute("aria-pressed", "true");

  await fan.goto(`/u/${authorHandle}`);
  await fan.getByRole("button", { name: "Follow" }).click();
  await expect(fan.getByText(/You're following/)).toBeVisible();

  await author.goto("/");
  // The like, the follow, and the badges for a first save and review.
  await author.getByRole("link", { name: "Notifications, 3 unread" }).click();
  await expect(author.getByRole("heading", { name: "Notifications" })).toBeVisible();
  await expect(author.getByRole("link", { name: /liked your review of Celeste/ })).toBeVisible();
  await expect(author.getByRole("link", { name: /started following you/ })).toBeVisible();
  // Seen: the bell clears without a reload, and stays clear.
  await expect(author.getByRole("link", { name: "Notifications", exact: true })).toBeVisible();
  await audit(author);
  // And the server agrees: a fresh page elsewhere has nothing unread.
  await author.goto("/games");
  await expect(author.getByRole("link", { name: "Notifications", exact: true })).toBeVisible();

  // Signed-out readers are sent to sign in.
  const visitor = await browser.newPage();
  await visitor.goto("/games/celeste");
  await expect(
    visitor
      .getByRole("listitem")
      .filter({ hasText: text })
      .getByRole("link", { name: `Sign in to like Player ${authorHandle}'s review` }),
  ).toBeVisible();

  await authorContext.close();
  await fanContext.close();
});
