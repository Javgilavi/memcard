import { type Browser, expect, type Page, test } from "@playwright/test";
import { followPeople, haveGames, rateGames } from "./database";
import { audit, gameCardLinks, signUp } from "./helpers";

/** Someone else, in a browser of their own that's closed again. */
async function another(browser: Browser, prefix: string) {
  const context = await browser.newContext();
  const handle = await signUp(await context.newPage(), prefix);
  await context.close();
  return handle;
}

async function follow(page: Page, handle: string) {
  await page.goto(`/u/${handle}`);
  await page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(page.getByRole("button", { name: "Following" })).toBeEnabled();
}

const section = (page: Page, name: string) =>
  page.locator("section").filter({ has: page.getByRole("heading", { level: 2, name }) });

test("friends find out what they can play together", async ({ browser, page }) => {
  const [ana, bea] = [await another(browser, "ana"), await another(browser, "bea")];
  const me = await signUp(page, "luis");
  await rateGames(ana, { "stardew-valley": 10 });
  await haveGames(ana, { valheim: "playing", hades: "finished", "portal-2": "finished" });
  await haveGames(bea, { valheim: "queued", "stardew-valley": "wishlist" });

  // Nobody to play with, and nothing to play.
  await page.goto("/together");
  await expect(page.getByText("Add your games first")).toBeVisible();
  await expect(page.getByText("Follow someone to play with")).toBeVisible();
  await audit(page);

  await haveGames(me, { valheim: "finished", "stardew-valley": "finished", hades: "finished" });
  await follow(page, ana);
  await follow(page, bea);

  // The one with the most games in common first. Hades is for one player.
  await page.goto("/together");
  const friends = page.getByRole("main").getByRole("listitem");
  await expect(friends).toHaveText([
    new RegExp(`Player ${ana}.*2 games in common`),
    new RegExp(`Player ${bea}.*1 game in common`),
  ]);
  await audit(page);
  await friends.first().getByRole("link").click();

  await expect(page).toHaveURL(new RegExp(`/together/${ana}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    `What can you and Player ${ana} play?`,
  );
  const both = section(page, "You both have").getByRole("listitem");
  await expect(both).toHaveCount(2);
  // What someone is playing comes first.
  await expect(both.nth(0)).toContainText("Valheim");
  await expect(both.nth(0)).toContainText(`Player ${ana} is playing it`);
  await expect(both.nth(1)).toContainText("Co-op · Online · Same screen");
  await expect(both.nth(1)).toContainText(`Player ${ana} loves it`);
  const one = section(page, "Only one of you has").getByRole("listitem");
  await expect(one).toHaveCount(1);
  await expect(one).toContainText("You don't have it");
  // New to both, to queue with a tap.
  const ideas = page.getByRole("region", { name: "New to both of you" });
  await expect(ideas.getByRole("listitem")).toHaveCount(12);
  await expect(ideas.getByTitle("Portal 2")).toHaveCount(0);
  await audit(page);

  // One way to play, and one player more.
  await page.getByRole("link", { name: "Same screen" }).click();
  await expect(page).toHaveURL(/\?how=split-screen$/);
  await expect(both).toHaveCount(1);
  await page.getByRole("link", { name: `Add Player ${bea}` }).click();
  await expect(page).toHaveURL(new RegExp(`/together/${ana}\\+${bea}\\?how=split-screen$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    `What can you, Player ${ana} and Player ${bea} play?`,
  );
  await expect(page.getByText("Nothing you all have yet")).toBeVisible();
  const almost = section(page, "Only one of you is missing").getByRole("listitem");
  await expect(almost).toHaveCount(1);
  await expect(almost).toContainText(`On Player ${bea}'s wishlist`);
  await audit(page);
  await page.getByRole("link", { name: "Any way" }).click();
  await expect(section(page, "You all have").getByRole("listitem")).toHaveCount(1);

  // Without the others, back to choosing.
  await page.getByRole("link", { name: `Take out Player ${ana}` }).click();
  await expect(page).toHaveURL(new RegExp(`/together/${bea}$`));
  await page.getByRole("link", { name: `Take out Player ${bea}` }).click();
  await expect(page).toHaveURL(/\/together$/);
});

test("one link works for everyone it names, and invites whoever isn't here yet", async ({
  browser,
  page,
}) => {
  const ana = await another(browser, "ana");
  await haveGames(ana, { valheim: "playing", hades: "finished" });
  const me = await signUp(page, "luis");
  await haveGames(me, { valheim: "queued" });
  await followPeople(me);

  const link = `/together/${me}+${ana}`;
  await page.goto(link);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    `What can you and Player ${ana} play?`,
  );
  // The people to add don't all fit on a phone: the row scrolls, not the page.
  await expect(page.getByRole("link", { name: /^Add friend/ })).toHaveCount(6);
  await audit(page);
  // Their own link is for others: they get to choose.
  await page.goto(`/together/${me}`);
  await expect(page).toHaveURL(/\/together$/);

  const context = await browser.newContext();
  const visitor = await context.newPage();
  await visitor.goto(link);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(
    `What could you play with Player ${me} and Player ${ana}?`,
  );
  await expect(gameCardLinks(visitor)).toHaveCount(1);
  // Some apps turn the plus of a link into a space.
  await visitor.goto(link.replaceAll("+", "%20"));
  await expect(gameCardLinks(visitor)).toHaveCount(1);
  await expect(visitor.getByRole("link", { name: "Create your free card" })).toHaveAttribute(
    "href",
    `/sign-up?next=${encodeURIComponent(link)}`,
  );
  await audit(visitor);
  const picture = await visitor.request.get(`${link}/opengraph-image`);
  expect(picture.headers()["content-type"]).toBe("image/png");
  expect((await visitor.request.get("/together/nobody_by_this_name")).status()).toBe(404);
  await context.close();
});
