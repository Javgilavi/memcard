import { expect, test } from "@playwright/test";
import { rateGames } from "./database";
import { audit, logFinished, openGame, signUp } from "./helpers";

test("following someone puts their saves in your feed", async ({ browser }) => {
  const authorContext = await browser.newContext();
  const author = await authorContext.newPage();
  const authorHandle = await signUp(author, "author");
  await openGame(author, "stardew", "Stardew Valley");
  await logFinished(author, 4, "Planted parsnips, lost a year of my life.");

  const reader = await browser.newPage();
  await signUp(reader, "reader");
  await reader.goto(`/u/${authorHandle}`);
  await reader.getByRole("button", { name: "Follow" }).click();
  await expect(reader.getByRole("button", { name: "Following" })).toBeEnabled();
  // The button flips instantly; the toast confirms the server saved it.
  await expect(reader.getByText(/You're following/)).toBeVisible();

  await reader.goto("/");
  const feed = reader.locator("section", { hasText: "From people you follow" });
  await expect(feed.getByText("Planted parsnips, lost a year of my life.")).toBeVisible();

  await reader.goto(`/u/${authorHandle}/followers`);
  await expect(reader.getByRole("link", { name: /Player reader_/ })).toBeVisible();
  await authorContext.close();
});

test("what a friend logs in one evening is one entry, and their review another", async ({
  browser,
}) => {
  const authorContext = await browser.newContext();
  const author = await authorContext.newPage();
  const handle = await signUp(author, "evening");
  await rateGames(
    handle,
    { hades: 9, celeste: 8, tunic: 7, "outer-wilds": 10, inside: 6, "portal-2": null },
    "2026-02-01",
  );
  await openGame(author, "stardew", "Stardew Valley");
  await logFinished(author, 4, "One more day, every day.");

  const readerContext = await browser.newContext();
  const reader = await readerContext.newPage();
  await signUp(reader, "reader");
  await reader.goto(`/u/${handle}`);
  await reader.getByRole("button", { name: "Follow" }).click();
  await expect(reader.getByText(/You're following/)).toBeVisible();

  await reader.goto("/");
  const feed = reader.locator("section", {
    has: reader.getByRole("heading", { name: "From people you follow" }),
  });
  const evening = feed.getByRole("article").filter({ hasText: "finished 6 games" });
  await expect(feed.getByRole("article")).toHaveCount(2);
  await expect(feed.getByText("One more day, every day.")).toBeVisible();
  // Four covers and the way to the rest.
  await expect(evening.locator('a[href^="/games/"]')).toHaveCount(4);
  await audit(reader);
  await evening.getByRole("link", { name: `2 more games from Player ${handle}` }).click();

  await expect(reader.getByRole("heading", { level: 1, name: "Friends' activity" })).toBeVisible();
  await expect(evening).toHaveCount(0);
  const all = reader.getByRole("article").filter({ hasText: "finished 6 games" });
  await expect(all.locator('a[href^="/games/"]')).toHaveCount(6);
  await expect(all.getByRole("img", { name: "5 out of 5 blocks" })).toBeVisible();
  await audit(reader);
  await authorContext.close();
  await readerContext.close();
});
