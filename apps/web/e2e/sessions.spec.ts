import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { playOnSteam } from "./database";
import { audit, signUp } from "./helpers";

test("play on Steam becomes a session, with its hours only for the player", async ({
  page,
  browser,
}) => {
  const handle = await signUp(page, "ses");
  await page.goto(`/u/${handle}`);
  await expect(page.getByText("Your sessions can log themselves")).toBeVisible();

  await playOnSteam(handle, "celeste", 50);
  await page.goto(`/u/${handle}`);
  await expect(page.getByRole("heading", { name: "Play activity" })).toBeVisible();
  await expect(page.getByText("over 1 day in the last six months")).toBeVisible();
  const latest = page.locator("section", {
    has: page.getByRole("heading", { name: "Latest sessions" }),
  });
  await expect(latest.getByRole("link", { name: "Celeste" })).toBeVisible();
  await expect(latest.getByText("50m")).toBeVisible();
  await expect(latest.getByText(/^~\d\d:\d\d–\d\d:\d\d$/)).toBeVisible();
  await page.locator('.activity-day[data-minutes="50"]').hover();
  await expect(page.getByText(/· 50m$/)).toBeVisible();
  await audit(page);

  await page.goto(`/u/${handle}/diary`);
  await page.getByRole("link", { name: "Sessions", exact: true }).click();
  await expect(page).toHaveURL(/view=sessions/);
  await expect(page.getByText("from Steam")).toBeVisible();
  await audit(page);

  // Home adds up the week.
  await page.goto("/");
  const week = page.locator("section", { has: page.getByRole("heading", { name: "Your week" }) });
  await expect(week.getByText("50m").first()).toBeVisible();
  await expect(week.getByRole("link", { name: "Celeste" })).toBeVisible();

  // A session that logged itself can still have the player's own note.
  await page.goto(`/u/${handle}/diary?view=sessions`);
  await page.getByRole("main").getByRole("link", { name: "Celeste" }).first().click();
  await page.getByRole("button", { name: /^Add a note to the session/ }).click();
  await page.getByLabel(/^Note for the session/).fill("Finally past the mirror");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("Finally past the mirror")).toBeVisible();
  await expect(page.getByText("Note saved")).toBeVisible();
  // Keyboards go on from where they were.
  await expect(page.getByRole("button", { name: /^Edit note/ })).toBeFocused();
  // From the top: the fixed header covers half the title otherwise.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await audit(page);

  // A visitor gets the game, the day and the length. The hours aren't even in the page's data.
  const visitorContext = await browser.newContext();
  const visitor = await visitorContext.newPage();
  for (const path of [`/u/${handle}`, `/u/${handle}/diary?view=sessions`]) {
    await visitor.goto(path);
    await expect(visitor.getByText("50m").first()).toBeVisible();
    await expect(visitor.getByText(/~\d\d:\d\d/)).toHaveCount(0);
    expect(await visitor.content()).not.toMatch(/(startedAt|endedAt)\\?":\\?"\$?D?\d{4}/);
  }
  await visitorContext.close();
});

test("disconnecting Steam can take back what it brought in", async ({ page }) => {
  const handle = await signUp(page, "ses");
  await playOnSteam(handle, "hades", 40);
  await page.goto("/settings/connections");
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await audit(page);
  await page.getByRole("button", { name: "Disconnect and remove them" }).click();
  await expect(page.getByText("Disconnected, and what it brought in is gone.")).toBeVisible();
  await page.goto(`/u/${handle}/diary?view=sessions`);
  await expect(page.getByText("No sessions yet.")).toBeVisible();
});

test("scheduled jobs only answer to the scheduler", async ({ request }) => {
  const { schedules } = JSON.parse(
    readFileSync(new URL("../vercel.json", import.meta.url), "utf8"),
  ) as { schedules: Record<string, { path: string; requestMethod: string }> };
  expect(Object.keys(schedules)).toEqual(["accounts-sync", "weekly-digest", "players-backup"]);
  for (const { path, requestMethod } of Object.values(schedules)) {
    // Vercel would send POST otherwise, and nobody would notice the job never runs.
    expect(requestMethod).toBe("GET");
    for (const authorization of ["", "Bearer nope"])
      expect((await request.get(path, { headers: { authorization } })).status(), path).toBe(401);
  }
});
