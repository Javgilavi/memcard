import { expect, test } from "@playwright/test";

// Light versions of memcard for AI assistants (lib/agent-views.ts, app/llms.txt).

test("a game's Markdown version has its facts, rating and links", async ({ request }) => {
  const res = await request.get("/games/hades.md");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/markdown");
  expect(res.headers()["cache-control"]).toContain("s-maxage=86400");
  expect(res.headers()["x-robots-tag"]).toBe("noindex");
  expect(res.headers().link).toMatch(/\/games\/hades>; rel="canonical"/);
  const md = await res.text();
  expect(md).toMatch(/^# Hades \(2020\)/);
  expect(md).toContain("- **Developer:** Supergiant Games");
  expect(md).toMatch(/- \*\*memcard rating:\*\* /);
  expect(md).toMatch(/- \*\*Page:\*\* http[^\n]+\/games\/hades/);
  expect(md).toContain("## Where to play");
  // Small: a few kilobytes against hundreds for the page.
  expect(md.length).toBeLessThan(20_000);
});

test("a game's JSON version", async ({ request }) => {
  const res = await request.get("/games/hades.json");
  expect(res.status()).toBe(200);
  const game = await res.json();
  expect(game).toMatchObject({
    slug: "hades",
    title: "Hades",
    developers: ["Supergiant Games"],
    rating: { scale: "0.5-5 blocks" },
  });
  expect(game.url).toMatch(/\/games\/hades$/);
  expect(game.markdown).toMatch(/\/games\/hades\.md$/);
  expect(Array.isArray(game.platforms)).toBe(true);
  expect(Array.isArray(game.similar)).toBe(true);
});

test("unknown games are a 404 in both formats", async ({ request }) => {
  expect((await request.get("/games/no-such-game-here.md")).status()).toBe(404);
  const json = await request.get("/games/no-such-game-here.json");
  expect(json.status()).toBe(404);
  expect((await json.json()).error).toBe("not_found");
});

test("asking for Markdown gets the light version at the page's own address", async ({
  request,
}) => {
  const md = await request.get("/games/hades", { headers: { accept: "text/markdown" } });
  expect(md.headers()["content-type"]).toContain("text/markdown");
  expect(await md.text()).toMatch(/^# Hades/);
  // Browsers, which ask for HTML, still get the page.
  const html = await request.get("/games/hades", {
    headers: { accept: "text/html,application/xhtml+xml,text/markdown;q=0.9" },
  });
  expect(html.headers()["content-type"]).toContain("text/html");
});

test("game pages point to their light versions", async ({ request }) => {
  const html = await (await request.get("/games/hades")).text();
  expect(html).toMatch(
    /<link rel="alternate" type="text\/markdown" href="[^"]*\/games\/hades\.md"/,
  );
  expect(html).toMatch(
    /<link rel="alternate" type="application\/json" href="[^"]*\/games\/hades\.json"/,
  );
});

test("llms.txt explains where the data is", async ({ request }) => {
  const res = await request.get("/llms.txt");
  expect(res.status()).toBe(200);
  const text = await res.text();
  expect(text).toMatch(/^# memcard\n/);
  expect(text).toMatch(/page at http[^\s]+\/games\/<slug>,/);
  expect(text).toMatch(/\/games\/hades\.md/);
  expect(text).toContain("Accept: text/markdown");
  expect(text).toMatch(/sitemap-index\.xml/);
});
