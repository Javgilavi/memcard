import { expect, type Page } from "@playwright/test";

export function uniqueHandle(prefix = "e2e") {
  return `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`.slice(0, 20);
}

/** Signs up a fresh user and returns their handle. The display name is "Player <handle>". */
export async function signUp(page: Page, prefix?: string) {
  const handle = uniqueHandle(prefix);
  await page.goto("/sign-up");
  await page.getByLabel("Display name").fill(`Player ${handle}`);
  await page.getByLabel("Handle").fill(handle);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("link", { name: "Diary" })).toBeVisible();
  return handle;
}

export async function openGame(page: Page, query: string, title: string) {
  await page.getByRole("combobox", { name: "Search games" }).fill(query);
  await page
    .getByRole("option", { name: new RegExp(title) })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

/** Logs the game currently open as finished, with a rating given in whole blocks. */
export async function logFinished(page: Page, blocks: number, review?: string) {
  await page.getByRole("button", { name: "Save a play" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: `${blocks} blocks` })
    .click({ position: { x: 30, y: 18 } });
  if (review) await dialog.getByLabel("Review").fill(review);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/saves\//);
}

/** Card links point at game pages; this skips the separate "Steam ↗" chips. */
export const gameCardLinks = (page: Page) => page.locator('main .game-card > a[href^="/games/"]');
