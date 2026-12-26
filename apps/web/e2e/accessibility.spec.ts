import { expect, type Page, test } from "@playwright/test";
import { giveLongName, makeShelf, rateGames, startedPlaying } from "./database";
import { audit, settle, signUp } from "./helpers";

/** A player with something on every page: ratings, saves and a shelf with games. */
async function playerWithGames(page: Page, shelfTitle = "Games for a long train ride") {
  const handle = await signUp(page, "a11y");
  await rateGames(handle, { hades: 9, celeste: 7, "portal-2": 10 }, "2026-05-02");
  const shelf = await makeShelf(handle, shelfTitle, ["hades", "portal-2"]);
  await page.goto(`/u/${handle}/diary`);
  const save = await page.locator('main a[href^="/saves/"]').first().getAttribute("href");
  return { handle, profile: `/u/${handle}`, shelf, save: save as string };
}

/** What Tab stops at on this page without anyone seeing it, because something covers all of it. */
async function hiddenStops(page: Page, stops = 45) {
  const hidden: string[] = [];
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press("Tab");
    const name = await page.evaluate(() => {
      const el = document.activeElement;
      const box = el?.getBoundingClientRect();
      // Nothing to see in the skip link before it shows, or in the radio buttons under a label.
      if (!el || !box || el === document.body || box.width < 2 || box.height < 2) return null;
      const seen = [
        [box.left + 2, box.top + 2],
        [box.left + box.width / 2, box.top + box.height / 2],
        [box.right - 2, box.bottom - 2],
      ].some(([x, y]) => {
        const top = document.elementFromPoint(x as number, y as number);
        return top !== null && (el.contains(top) || top.contains(el));
      });
      return seen ? null : (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName).trim();
    });
    if (name) hidden.push(name.slice(0, 60));
  }
  return hidden;
}

test.describe("accessibility", () => {
  test("public pages", async ({ page }) => {
    for (const path of [
      "/",
      "/games",
      "/games/hades",
      "/games-like/hades",
      "/releases",
      "/series/dark-souls",
      "/search?q=zelda",
      "/shelves",
      "/community",
      "/sign-in",
    ]) {
      await page.goto(path);
      await audit(page);
    }
  });

  test("public pages in the dark theme", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    for (const path of [
      "/",
      "/games",
      "/games/hades",
      "/games-like/hades",
      "/releases",
      "/community",
      "/daily",
      "/daily/past",
      "/install",
    ]) {
      await page.goto(path);
      await audit(page);
    }
  });

  test("signed-in pages", async ({ page }) => {
    const handle = await signUp(page, "a11y");
    for (const path of ["/", `/u/${handle}`, `/u/${handle}/stats`, "/settings", "/notifications"]) {
      await page.goto(path);
      await audit(page);
    }
  });

  test("a player's pages in the dark theme", async ({ page }) => {
    const { profile, shelf, save } = await playerWithGames(page);
    await page.emulateMedia({ colorScheme: "dark" });
    for (const path of ["/", profile, `${profile}/stats`, `${profile}/ratings`, shelf, save]) {
      await page.goto(path);
      await audit(page);
    }
  });

  // 320 pixels is a computer's window enlarged four times, for people who need big letters. What
  // players write doesn't widen a page either: a name without spaces, or a pasted link.
  test("nothing needs scrolling sideways in a very narrow window", async ({ page }) => {
    const { handle, profile, shelf, save } = await playerWithGames(page, "M".repeat(80));
    await giveLongName(handle);
    await page.setViewportSize({ width: 320, height: 640 });
    for (const path of [
      "/",
      "/games",
      "/games/hades",
      "/games-like/hades",
      "/releases",
      "/series/dark-souls",
      "/community",
      "/daily",
      "/daily/past",
      "/people",
      "/playing",
      "/settings",
      "/settings/connections",
      "/settings/notifications",
      "/settings/account",
      profile,
      `${profile}/ratings`,
      `${profile}/stats`,
      `${profile}/wrapped/2026`,
      shelf,
      save,
    ]) {
      await page.goto(path);
      await settle(page);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, `${path} is ${width} pixels wide`).toBeLessThanOrEqual(320);
    }
    // With the clock running, which shows on every page.
    await startedPlaying(handle, "the-legend-of-zelda-breath-of-the-wild", 83);
    for (const path of ["/", "/playing"]) {
      await page.goto(path);
      await settle(page);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, `${path} is ${width} pixels wide`).toBeLessThanOrEqual(320);
    }
  });

  test("the keyboard never stops behind the bars that stay on screen", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const path of ["/games", "/games/hades"]) {
      await page.goto(path);
      await settle(page);
      expect(await hiddenStops(page), path).toEqual([]);
    }
    // The strip that says what they're playing makes the top bar taller.
    await startedPlaying(await signUp(page, "a11y"), "celeste", 5);
    for (const path of ["/games", "/playing"]) {
      await page.goto(path);
      await settle(page);
      expect(await hiddenStops(page), path).toEqual([]);
    }
  });

  test("high contrast still says how many blocks and which tab", async ({ page }) => {
    const { profile } = await playerWithGames(page);
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto(`${profile}/ratings`);
    const colours = await page.evaluate(() => {
      const fill = (el: Element | null | undefined) => el && getComputedStyle(el).backgroundColor;
      return {
        page: fill(document.body),
        block: fill(document.querySelector('main [role="img"][aria-label$="5 blocks"] .bg-signal')),
        tab: fill(document.querySelector('main a[aria-current="page"].text-paper')),
      };
    });
    expect(colours.block).toBeTruthy();
    expect(colours.block).not.toBe(colours.page);
    expect(colours.tab).toBe(colours.block);
  });
});
