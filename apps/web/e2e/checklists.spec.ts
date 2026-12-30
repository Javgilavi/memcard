import { expect, type Page, test } from "@playwright/test";
import { haveGames, makeShelf } from "./database";
import { audit, signUp, uniqueHandle } from "./helpers";

const LIST = "/checklists/100-games";
const box = (page: Page, title: string) =>
  page.getByRole("checkbox", { name: `I've played ${title}`, exact: true });
/** Taps a cover: the box itself is hidden behind it. */
const tap = (page: Page, title: string) =>
  page
    .locator("label")
    .filter({ has: box(page, title) })
    .click();
const number = (page: Page) => page.getByRole("status").filter({ hasText: "of 100" });

test("a visitor ticks games, and they're in their library when they sign up", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "How many of these 100 games have you played?" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Count yours" }).click();
  await expect(page).toHaveURL(new RegExp(`${LIST}$`));
  const cards = page.getByRole("list", { name: "Games" }).getByRole("listitem");
  await expect(cards).toHaveCount(100);
  await expect(number(page)).toHaveText("0 of 100");
  await audit(page);

  for (const title of ["Minecraft", "Portal 2", "Stardew Valley"]) await tap(page, title);
  await expect(number(page)).toHaveText("3 of 100");
  // A second tap takes it out; the keyboard works too.
  await tap(page, "Portal 2");
  await box(page, "Hades").focus();
  await page.keyboard.press("Space");
  await expect(number(page)).toHaveText("3 of 100");
  await expect(
    page.getByRole("heading", { name: "You've played 3 of these 100 games" }),
  ).toBeVisible();
  await audit(page);

  // They stay in the browser, for the other lists too.
  await page.reload();
  await expect(box(page, "Hades")).toBeChecked();
  await page.goto("/checklists/40-indie-games");
  await expect(page.getByRole("status").filter({ hasText: "of 40" })).toHaveText("2 of 40");
  await page.goto(LIST);
  await expect(number(page)).toHaveText("3 of 100");

  // An account, from the list itself: they're back on it, with the games in their library.
  await page.getByRole("article").getByRole("link", { name: "Create your free card" }).click();
  await expect(page).toHaveURL(/\/sign-up\?next=/);
  const handle = uniqueHandle("ticks");
  await page.getByLabel("Display name").fill(`Player ${handle}`);
  await page.getByLabel("Handle").fill(handle);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(new RegExp(`${LIST}$`));
  await expect(page.getByText("The 3 games you ticked are in your library.")).toBeVisible();
  await expect(box(page, "Hades")).toBeChecked();
  await expect(box(page, "Hades")).toBeDisabled();
  await expect(number(page)).toHaveText("3 of 100");
  expect(await page.evaluate(() => localStorage.getItem("memcard:ticked"))).toBeNull();

  // The next one waits for the button: nothing goes in a library by accident.
  await tap(page, "Portal 2");
  await expect(number(page)).toHaveText("4 of 100");
  await page.getByRole("button", { name: "Add 1 to your library" }).click();
  await expect(page.getByText("1 game is in your library now.")).toBeVisible();
  await expect(box(page, "Portal 2")).toBeDisabled();
  await audit(page);
  await page.goto(`/u/${handle}/queue?status=finished`);
  await expect(page.getByRole("link", { name: /Portal 2/ }).first()).toBeVisible();
});

test("a link dares a friend, and says who is ahead", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // Computers without a share sheet copy the link; a phone's would open here.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
  });
  const handle = await signUp(page, "dare");
  await haveGames(handle, { minecraft: "finished", hades: "dropped", celeste: "queued" });
  await page.goto("/checklists");
  const mine = page.getByRole("listitem").filter({ hasText: "100 games" });
  await expect(mine.getByText("You've played 2")).toBeVisible();
  await audit(page);
  await mine.getByRole("link", { name: "100 games" }).click();
  await expect(number(page)).toHaveText("2 of 100");
  // Waiting in the queue isn't playing it.
  await expect(box(page, "Celeste")).not.toBeChecked();
  await page.getByRole("button", { name: "Dare a friend" }).click();
  await expect(page.getByText("Link copied")).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(new RegExp(`${LIST}#${handle}-2$`));

  // Their own link says nothing to them.
  await page.goto(link);
  await page.reload();
  await expect(number(page)).toHaveText("2 of 100");
  await expect(page.getByText("has played 2 of these")).toHaveCount(0);

  await context.clearCookies();
  await page.goto("/checklists/20-quiet-games");
  await page.goto(link);
  await expect(
    page.getByText(`@${handle} has played 2 of these. How many have you?`),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: `See @${handle}'s memory card` })).toHaveAttribute(
    "href",
    `/u/${handle}`,
  );
  await audit(page);
  await tap(page, "Minecraft");
  await expect(number(page)).toContainText(`1 behind @${handle}`);
  await tap(page, "Terraria");
  await expect(number(page)).toContainText(`Level with @${handle}`);
  await tap(page, "Hades");
  await expect(number(page)).toContainText(`1 ahead of @${handle}`);

  // More than there are is nobody's number.
  await page.goto("/checklists/20-quiet-games#ana-21");
  await page.reload();
  await expect(page.getByRole("status").filter({ hasText: "of 20" })).toBeVisible();
  await expect(page.getByText("has played 21")).toHaveCount(0);
});

test("the ticks make a picture for stories, drawn in the browser", async ({ page }) => {
  await page.goto(LIST);
  for (const title of ["Minecraft", "Portal 2"]) await tap(page, title);
  await page.getByRole("button", { name: "Picture for stories" }).click();
  const picture = page.getByRole("dialog").getByRole("img", { name: /^2 of 100 games/ });
  await expect(picture).toBeVisible();
  const size = await picture.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  });
  expect(size).toEqual([1080, 1920]);
  await audit(page);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Save picture" }).click();
  expect((await download).suggestedFilename()).toBe("memcard-100-games.png");
});

test("a player dares their friends with a shelf of their own", async ({ page, browser }) => {
  test.slow(); // Its owner, and a friend who joins.
  const owner = await signUp(page, "shelfdare");
  const five = ["hades", "celeste", "portal-2", "minecraft", "terraria"];
  const shelf = await makeShelf(owner, "Games to grow up with", five);
  const few = await makeShelf(owner, "Too few to count", five.slice(1));
  await haveGames(owner, { hades: "finished", "portal-2": "finished" });

  await page.goto(few);
  await expect(page.getByRole("button", { name: "Share shelf" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Dare your friends" })).toHaveCount(0);
  await page.goto(`${few}/played`);
  await expect(page).toHaveURL(new RegExp(`${few}$`));

  await page.goto(shelf);
  await page.getByRole("link", { name: "Dare your friends" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "How many of these 5 games have you played?" }),
  ).toBeVisible();
  const count = (on: Page) => on.getByRole("status").filter({ hasText: "of 5" });
  await expect(count(page)).toHaveText("2 of 5");
  await audit(page);

  // Their friend has no account. Our own lists know what they tick here, and the other way round.
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(LIST);
  await tap(friend, "Hades");
  await friend.goto(`${shelf}/played#${owner}-2`);
  await expect(friend.getByText(`@${owner} has played 2 of these.`)).toBeVisible();
  await expect(count(friend)).toContainText(`1 behind @${owner}`);
  await tap(friend, "Celeste");
  await tap(friend, "Terraria");
  await expect(count(friend)).toContainText(`1 ahead of @${owner}`);
  await audit(friend);
  await friend.getByRole("button", { name: "Picture for stories" }).click();
  await expect(
    friend.getByRole("dialog").getByRole("img", { name: /^3 of 5 games/ }),
  ).toBeVisible();
  await friend.keyboard.press("Escape");

  await friend.getByRole("article").getByRole("link", { name: "Create your free card" }).click();
  const handle = uniqueHandle("dared");
  await friend.getByLabel("Display name").fill(`Player ${handle}`);
  await friend.getByLabel("Handle").fill(handle);
  await friend.getByLabel("Email").fill(`${handle}@example.test`);
  await friend.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await friend.getByRole("button", { name: "Create account" }).click();
  // Back where they were, and still dared.
  await expect(friend).toHaveURL(new RegExp(`${shelf}/played#${owner}-2$`));
  await expect(friend.getByText("The 3 games you ticked are in your library.")).toBeVisible();
  await expect(count(friend)).toContainText(`1 ahead of @${owner}`);

  // The shelf itself leads there too.
  await friend.getByRole("link", { name: "Games to grow up with" }).click();
  await friend.getByRole("link", { name: "How many have you played?" }).click();
  await expect(friend).toHaveURL(new RegExp(`${shelf}/played(#.*)?$`));
  const picture = await friend.request.get(`${shelf}/played/opengraph-image`);
  expect(picture.headers()["content-type"]).toBe("image/png");
  await friend.context().close();
});

test("ticks from before an account are part of the first steps", async ({ page }) => {
  await page.goto(LIST);
  await tap(page, "Minecraft");
  const handle = await signUp(page, "tickstart");
  await expect(page).toHaveURL(/\/start$/);
  await expect(page.getByText("The game you ticked is in your library.")).toBeVisible();
  await page.goto(`/u/${handle}/queue?status=finished`);
  await expect(page.getByRole("link", { name: /Minecraft/ }).first()).toBeVisible();
});

test("search engines and shared links know what each list is", async ({ request }) => {
  const page = await (await request.get(LIST)).text();
  expect(page).toContain("<title>How many of these 100 games have you played? · memcard</title>");
  expect(page).toContain('"@type":"ItemList"');
  expect(page).toContain('"numberOfItems":100');
  const picture = await request.get(`${LIST}/opengraph-image`);
  expect(picture.headers()["content-type"]).toBe("image/png");
  expect(await (await request.get("/sitemap-0.xml")).text()).toContain(`${LIST}</loc>`);
  expect((await request.get("/checklists/7-games")).status()).toBe(404);
});
