import { expect, test } from "@playwright/test";
import { announceGame, haveGames, rateGames } from "./database";
import { audit, logFinished, openGame, signUp } from "./helpers";

const CACHE = "public, max-age=3600, s-maxage=43200, stale-while-revalidate=604800";

test("the games a player waits for go into their calendar by themselves", async ({
  page,
  browser,
}) => {
  const handle = await signUp(page, "dates");
  const wishlist = `/u/${handle}/queue?status=wishlist`;
  await haveGames(handle, { hades: "wishlist" });
  await page.goto(wishlist);
  // Nothing to come: nothing to put anywhere.
  await expect(page.getByRole("main").getByRole("link", { name: /^Hades/ })).toBeVisible();
  const offer = page.getByText("Put the release days in your calendar");
  await expect(offer).toHaveCount(0);

  const soon = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  const title = `Knights, Kings; and ${Date.now().toString(36)}`;
  const game = await announceGame(title, soon);
  const someYear = await announceGame(`Some year ${Date.now().toString(36)}`, "2031-01-01");
  await haveGames(handle, { [game.slug]: "wishlist", [someYear.slug]: "queued" });
  try {
    await page.goto(wishlist);
    await offer.click();
    await expect(page.getByText(/^1 game you want has a release day to come\./)).toBeVisible();
    const address = page.getByRole("textbox", { name: "Address of your calendar" });
    await expect(address).toHaveValue(new RegExp(`^https?://[^/]+/u/${handle}/releases\\.ics$`));
    const webcal = (await address.inputValue()).replace(/^https?/, "webcal");
    await expect(page.getByRole("link", { name: "Open in Calendar" })).toHaveAttribute(
      "href",
      webcal,
    );
    await audit(page);

    // A calendar has no account here, and asks often.
    const visitor = await browser.newContext();
    const response = await visitor.request.get(`/u/${handle}/releases.ics`);
    expect(response.status()).toBe(200);
    expect(response.headers()).toMatchObject({
      "content-type": "text/calendar; charset=utf-8",
      "cache-control": CACHE,
      "vercel-cache-tag": "showcases",
      "x-robots-tag": "noindex",
    });
    const calendar = (await response.text()).replaceAll("\r\n ", "");
    expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(calendar).toContain(`DTSTART;VALUE=DATE:${soon.replaceAll("-", "")}\r\n`);
    expect(calendar).toContain(`SUMMARY:${title.replace(/[\\,;]/g, "\\$&")} is out\r\n`);
    expect(calendar).toContain(`/games/${game.slug}\r\n`);
    expect((await visitor.request.get("/u/nobody_by_this_name/releases.ics")).status()).toBe(404);
    await visitor.close();
  } finally {
    await game.gone();
    await someYear.gone();
  }
});

test("a player's diary is a feed that readers find by themselves", async ({ page, browser }) => {
  const handle = await signUp(page, "feed");
  // What a library brings at once isn't news.
  await rateGames(handle, { celeste: 7 });
  await openGame(page, "hades", "Hades");
  await logFinished(page, 5, "Fish & <b>chips</b>, again");

  await page.goto("/settings#elsewhere");
  const address = page.getByRole("textbox", { name: "Address of your feed" });
  await expect(address).toHaveValue(new RegExp(`/u/${handle}/diary\\.xml$`));

  const visitor = await browser.newContext();
  const reader = await visitor.newPage();
  for (const path of [`/u/${handle}`, `/u/${handle}/diary`]) {
    await reader.goto(path);
    const link = reader.locator('link[rel="alternate"][type="application/rss+xml"]');
    await expect(link).toHaveAttribute("href", new RegExp(`/u/${handle}/diary\\.xml$`));
  }
  const response = await visitor.request.get(`/u/${handle}/diary.xml`);
  expect(response.headers()).toMatchObject({
    "content-type": "application/rss+xml; charset=utf-8",
    "cache-control": CACHE,
    "vercel-cache-tag": "showcases",
  });
  // Read as a feed reader does, the XML first and then the HTML in it.
  const feed = await reader.evaluate(
    (text) => {
      const xml = new DOMParser().parseFromString(text, "application/xml");
      const read = (name: string, inside: ParentNode = xml) =>
        inside.querySelector(name)?.textContent ?? "";
      const html = new DOMParser().parseFromString(read("item > description"), "text/html");
      return {
        broken: xml.querySelector("parsererror") !== null,
        name: read("channel > title"),
        items: [...xml.querySelectorAll("item")].map((item) => read("title", item)),
        link: read("item > link"),
        words: [...html.querySelectorAll("p")].at(-1)?.innerHTML,
        cover: html.querySelector("img")?.getAttribute("src"),
      };
    },
    await response.text(),
  );
  expect(feed).toMatchObject({
    broken: false,
    name: `Player ${handle}'s diary`,
    items: ["Hades, 5/5"],
    words: "Fish &amp; &lt;b&gt;chips&lt;/b&gt;, again",
  });
  expect(feed.link).toMatch(/^https?:\/\/[^/]+\/saves\/[\w-]+$/);
  expect(feed.cover).toMatch(/^https?:\/\//);
  await visitor.close();
});
