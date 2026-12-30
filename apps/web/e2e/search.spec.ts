import { expect, test } from "@playwright/test";
import { audit, signUp } from "./helpers";

const HADES = "https://store.steampowered.com/app/1145360/Hades/?l=spanish";

test("a pasted link finds its game", async ({ page }) => {
  await page.goto("/search");
  // The page is there for searching: the cursor is in the box already.
  const box = page.getByRole("combobox", { name: "Search games" });
  await expect(box).toBeFocused();
  await box.fill(HADES);
  const option = page.getByRole("option");
  await expect(option).toHaveCount(1);
  await expect(option).toContainText("Hades");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/games\/hades$/);

  // By its name in the address, where the shop has no number for it.
  await page.goto(`/search?q=${encodeURIComponent("https://www.gog.com/en/game/hollow_knight")}`);
  await expect(page).toHaveURL(/\/games\/hollow-knight$/);
});

test("a game shared from another app opens in memcard", async ({ page, request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  const { action, params } = manifest.share_target as {
    action: string;
    params: { title: string; text: string; url: string };
  };
  const share = (what: { title?: string; text?: string; url?: string }) =>
    page.goto(
      `${action}?${new URLSearchParams({
        [params.title]: what.title ?? "",
        [params.text]: what.text ?? "",
        [params.url]: what.url ?? "",
      })}`,
    );

  await signUp(page, "sharer");
  await share({ title: "Hades on Steam", text: `Look at this: ${HADES}` });
  await expect(page).toHaveURL(/\/games\/hades$/);
  await expect(page.getByRole("button", { name: "Wishlist" })).toBeVisible();

  // An address without a name in it: the page's own has to do.
  await share({
    title: "Celeste | Official PlayStation™Store US",
    url: "https://store.playstation.com/en-us/concept/228748",
  });
  await expect(page).toHaveURL(/\/games\/celeste$/);
});

test("a link to a game we don't have says so, and the page keeps its width", async ({ page }) => {
  const fits = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()?.width ?? 0,
    );
  await page.goto(
    `/search?q=${encodeURIComponent("https://store.steampowered.com/app/999999999")}`,
  );
  await expect(page.getByText("We don't know the game of that link.")).toBeVisible();
  await fits();

  await page.goto(`/search?q=${"qwertyuiop".repeat(12)}`);
  await expect(page.getByText(/^No games match/)).toBeVisible();
  await fits();
});

test("without anything to search for, it offers other ways in", async ({ page }) => {
  await page.goto("/search");
  await page.getByRole("main").getByRole("link", { name: "Puzzle" }).click();
  await expect(page).toHaveURL(/\/games\?genre=puzzle$/);
});

test("a console, a genre or a label is a list of games, not a title", async ({ page }) => {
  await page.goto("/search?q=open+world+rpgs+for+pc");
  const kind = page.getByRole("region", {
    name: "Games: Open world · Role-playing (RPG) · PC (Microsoft Windows)",
  });
  await expect(kind.getByRole("listitem").first()).toBeVisible();
  await audit(page);
  await kind.getByRole("link", { name: "See all" }).click();
  await expect(page).toHaveURL(/\/games\?tag=open-world&genre=role-playing-rpg&platform=win$/);
  await expect(
    page
      .getByRole("main")
      .getByRole("link", { name: /^Elden Ring/ })
      .first(),
  ).toBeVisible();

  // Its games, and the ones with that in their title.
  await page.goto("/search?q=portal");
  await expect(page.getByRole("region", { name: /^Games: / })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Portal 2/ }).first()).toBeVisible();
});

test("games like another one lead to the page about it", async ({ page }) => {
  await page.goto("/search?q=games+like+hades");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Results for “hades”");
  await page.getByRole("link", { name: "Games like Hades" }).click();
  await expect(page).toHaveURL(/\/games-like\/hades$/);
});
