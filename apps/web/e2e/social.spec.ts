import { expect, test } from "@playwright/test";
import { logFinished, openGame, signUp } from "./helpers";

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
  await expect(reader.getByRole("button", { name: "Following" })).toBeVisible();
  // The button flips instantly; the toast confirms the server saved it.
  await expect(reader.getByText(/You're following/)).toBeVisible();

  await reader.goto("/");
  const feed = reader.locator("section", { hasText: "From people you follow" });
  await expect(feed.getByText("Planted parsnips, lost a year of my life.")).toBeVisible();

  await reader.goto(`/u/${authorHandle}/followers`);
  await expect(reader.getByRole("link", { name: /Player reader_/ })).toBeVisible();
  await authorContext.close();
});
