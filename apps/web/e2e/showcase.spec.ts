import { expect, test } from "@playwright/test";
import { rateGames } from "./database";
import { audit, signUp } from "./helpers";

/** The size of a PNG, from its first bytes. */
const sizeOf = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

test("a player's picture for other sites, and what to paste to have it there", async ({
  page,
  browser,
}) => {
  const handle = await signUp(page, "show");
  await rateGames(handle, { hades: 10, celeste: 7, tunic: 8 });
  await page.goto("/settings#elsewhere");
  const section = page.locator("#elsewhere");
  await section.scrollIntoViewIfNeeded();
  const picture = section.getByRole("img", { name: /^Your picture for other sites/ });
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await audit(page);

  // GitHub's follows the reader's theme.
  const code = section.getByRole("textbox", { name: /^Code for/ });
  await expect(code).toHaveValue(new RegExp(`<a href="[^"]+/u/${handle}">`));
  await expect(code).toHaveValue(/prefers-color-scheme: dark\)" srcset="[^"]+\/card-dark\.png"/);
  await section.getByText("A forum", { exact: true }).click();
  await expect(code).toHaveValue(
    new RegExp(
      `^\\[url=(\\S+)/u/${handle}\\]\\[img\\]\\1/u/${handle}/card\\.png\\[/img\\]\\[/url\\]$`,
    ),
  );
  await section.getByText("Your page", { exact: true }).click();
  await expect(code).toHaveValue(/^<a href=.+<img .+ width="500" height="140"><\/a>$/);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await section.getByRole("button", { name: "Copy" }).first().click();
  await expect(section.getByRole("status").first()).toHaveText("Copied");
  const pasted = await page.evaluate(() => navigator.clipboard.readText());
  expect(pasted).toBe(await code.inputValue());

  // On another site it loads without an account, and the CDN keeps it for a while.
  const visitor = await browser.newContext();
  const pictures = [];
  for (const name of ["card.png", "card-dark.png"]) {
    const response = await visitor.request.get(`/u/${handle}/${name}`);
    expect(response.headers()).toMatchObject({
      "content-type": "image/png",
      "cache-control": "public, max-age=3600, s-maxage=43200, stale-while-revalidate=604800",
      "vercel-cache-tag": "showcases",
    });
    expect(response.headers()["cross-origin-resource-policy"]).toBeUndefined();
    const png = await response.body();
    expect(sizeOf(png)).toEqual([1000, 280]);
    pictures.push(png.toString("base64"));
  }
  expect(pictures[0]).not.toBe(pictures[1]);
  expect((await visitor.request.get("/u/nobody_by_this_name/card.png")).status()).toBe(404);
  await visitor.close();
});
