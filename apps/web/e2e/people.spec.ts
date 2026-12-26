import { expect, test } from "@playwright/test";
import { audit, openGame, readCode, signUp } from "./helpers";

test("find a friend, follow them back, and see what they're playing", async ({ browser }) => {
  const meContext = await browser.newContext();
  const me = await meContext.newPage();
  const myHandle = await signUp(me, "me");

  // I show my code to a friend, who follows me and starts playing Hades.
  await me.goto("/people");
  await me.getByText("With a friend right now? Show them your code").click();
  const card = await readCode(me.getByRole("img", { name: "A code that opens your profile" }));
  expect(new URL(card).pathname).toBe(`/u/${myHandle}`);
  const palContext = await browser.newContext();
  const pal = await palContext.newPage();
  const palHandle = await signUp(pal, "pal");
  await pal.goto(card);
  await pal.getByRole("button", { name: "Follow" }).click();
  await expect(pal.getByText(/You're following/)).toBeVisible();
  await openGame(pal, "hades", "Hades");
  await pal.getByRole("button", { name: "Playing", exact: true }).click();
  // The button flips at once; a reload shows the server saved it.
  await expect(pal.getByRole("button", { name: "Playing", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // The toast comes once the server saved it.
  await expect(pal.getByText("Marked as playing")).toBeVisible();
  await pal.reload();
  await expect(pal.getByRole("button", { name: "Playing", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Search finds them by handle, and says what they're playing.
  await me.goto("/people");
  await expect(me.getByRole("heading", { level: 1, name: "Find friends" })).toBeVisible();
  await expect(me.getByRole("button", { name: "Share my profile" })).toBeVisible();
  await me
    .getByRole("searchbox", { name: "Search players by name or handle" })
    .fill(`@${palHandle}`);
  await me.getByRole("button", { name: "Search", exact: true }).click();
  await expect(me).toHaveURL(/\/people\?q=/);
  const result = me
    .locator("section", { hasText: "Players matching" })
    .getByRole("listitem")
    .filter({ hasText: `@${palHandle}` });
  await expect(result.getByRole("link", { name: "Hades" })).toBeVisible();
  await audit(me);

  // Suggestions put people who follow you first, and you can follow back from there.
  await me.goto("/people");
  const suggestion = me
    .locator("section", { hasText: "People you might know" })
    .getByRole("listitem")
    .filter({ hasText: `@${palHandle}` });
  await expect(suggestion.getByText("Follows you")).toBeVisible();
  await suggestion.getByRole("button", { name: "Follow" }).click();
  await expect(me.getByText(/You're following/)).toBeVisible();

  await me.reload();
  const playing = me.locator("section", { hasText: "Your friends are playing" });
  await expect(playing.locator('.game-card a[href="/games/hades"]')).toBeVisible();
  await expect(playing.getByText(`Player ${palHandle}`)).toBeVisible();
  await audit(me);

  // The home page shows the same row.
  await me.goto("/");
  const home = me.locator("section", { hasText: "Your friends are playing" });
  await expect(home.locator('.game-card a[href="/games/hades"]')).toBeVisible();
  await expect(home.getByRole("link", { name: `Player ${palHandle}'s profile` })).toBeVisible();

  await palContext.close();
  await meContext.close();
});

test("signed out, the People page asks you to join", async ({ page }) => {
  await page.goto("/people");
  await expect(page.getByText("Play along with your friends")).toBeVisible();
  await audit(page);
});

test("a profile shows what they're playing and whether they follow you", async ({ browser }) => {
  const meContext = await browser.newContext();
  const me = await meContext.newPage();
  const myHandle = await signUp(me, "host");

  const palContext = await browser.newContext();
  const pal = await palContext.newPage();
  const palHandle = await signUp(pal, "buddy");
  await pal.goto(`/u/${myHandle}`);
  await pal.getByRole("button", { name: "Follow" }).click();
  await expect(pal.getByText(/You're following/)).toBeVisible();
  await openGame(pal, "celeste", "Celeste");
  await pal.getByRole("button", { name: "Playing", exact: true }).click();
  // The button flips at once; a reload shows the server saved it.
  await expect(pal.getByRole("button", { name: "Playing", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // The toast comes once the server saved it.
  await expect(pal.getByText("Marked as playing")).toBeVisible();
  await pal.reload();
  await expect(pal.getByRole("button", { name: "Playing", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await me.goto(`/u/${palHandle}`);
  await expect(me.getByText("Follows you")).toBeVisible();
  const playing = me.locator("section", { hasText: "Playing now" });
  await expect(playing.locator('.game-card a[href="/games/celeste"]')).toBeVisible();
  await audit(me);

  await palContext.close();
  await meContext.close();
});
