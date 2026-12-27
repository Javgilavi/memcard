import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import {
  AI_ASSISTANTS,
  BLOCKED_CRAWLERS,
  isBlockedCrawler,
  LINK_PREVIEWS,
  SAYS_ITS_A_PROGRAM,
  SEARCH_ENGINES,
  WELCOME_IN_THE_CATALOGUE,
} from "../src/lib/crawlers";
import { audit } from "./helpers";

// Training and SEO crawlers are turned away, and unknown ones from the catalogue; search engines, AI
// assistants and link previews are welcome (lib/crawlers.ts, vercel.json, proxy.ts, app/robots.ts).
const ua = {
  gptbot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
  claudebot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
  elevenlabs: "Mozilla/5.0 (compatible; ElevenlabsCrawler/1.0; +https://elevenlabs.io/docs/bots)",
  chatgptUser:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
  claudeUser:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
  perplexity:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
  googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  applebot:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
  whatsapp: "WhatsApp/2.23.20.0",
  facebook: "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  discord: "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
  mastodon: "http.rb/5.1.1 (Mastodon/4.2.0; +https://mastodon.social/) Bot",
  yandexImages: "Mozilla/5.0 (compatible; YandexImages/3.0; +http://yandex.com/bots)",
  metaSearch:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 (compatible; meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))",
};

/** Real people: a phone of a brand called Cubot, and one of any other. */
const phones = [
  "Mozilla/5.0 (Linux; Android 11; CUBOT NOTE 20) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
];
/** Programs nobody has written down: a new crawler, and one of a company we know. */
const strangers = [
  "Mozilla/5.0 (compatible; BrandNewBot/1.0; +https://example.com/about)",
  "SomeCrawler/0.1",
  "examplespider (+https://example.com)",
  "Mozilla/5.0 (compatible; SERankingPCFBot/1.0; +https://seranking.com/pcf)",
];

type Condition = { value: string };
type Rule = {
  src: string;
  has: Condition[];
  missing?: Condition[];
  mitigate: { action: string };
};
const { routes } = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as {
  routes: Rule[];
};

/** What Vercel does with a visitor before it reaches the site: the first rule for its name. */
const verdict = (path: string, agent: string) => {
  const says = ({ value }: Condition) => new RegExp(`^(?:${value})$`).test(agent);
  return routes.find(
    ({ src, has, missing = [] }) =>
      new RegExp(`^(?:${src})$`).test(path) && has.every(says) && !missing.some(says),
  )?.mitigate.action;
};

test("training crawlers get a 403 everywhere but robots.txt", async ({ request }) => {
  for (const agent of [ua.gptbot, ua.claudebot, ua.elevenlabs]) {
    const page = await request.get("/games/hades", { headers: { "user-agent": agent } });
    expect(page.status()).toBe(403);
    expect(await page.text()).toContain("robots.txt");
    expect((await request.get("/", { headers: { "user-agent": agent } })).status()).toBe(403);
    expect((await request.get("/robots.txt", { headers: { "user-agent": agent } })).status()).toBe(
      200,
    );
  }
});

// The names have to be written out in each: none of the three can read the list.
test("every place that refuses crawlers knows the same names", () => {
  const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  const names = BLOCKED_CRAWLERS.join("|");
  const welcome = WELCOME_IN_THE_CATALOGUE.join("|").replaceAll(".", "\\.");
  expect(read("src/proxy.ts")).toContain(`(?:${names})`);
  const caddy = read("../../deploy/Caddyfile");
  for (const list of [names, welcome, SAYS_ITS_A_PROGRAM]) expect(caddy).toContain(`(${list})`);
  const lists = routes.flatMap(({ has, missing = [] }) => [...has, ...missing]);
  expect(lists.map(({ value }) => value)).toEqual(
    [names, SAYS_ITS_A_PROGRAM, welcome].map((list) => `.*(?:${list}).*`),
  );
  for (const agent of [ua.googlebot, ua.applebot, ua.whatsapp, ua.facebook, ua.discord])
    expect(isBlockedCrawler(agent), agent).toBe(false);
});

test("AI assistants, search engines and link previews read game pages", async ({ request }) => {
  const { gptbot, claudebot, elevenlabs, ...welcome } = ua;
  for (const agent of Object.values(welcome)) {
    const page = await request.get("/games/hades", { headers: { "user-agent": agent } });
    expect(page.status(), agent).toBe(200);
    expect(await page.text()).toContain("Hades");
  }
});

test("robots.txt names the welcome and the blocked", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  const groups = robots.split(/\n\s*\n/);
  const group = (name: string) =>
    groups.find((g) => g.toLowerCase().includes(`user-agent: ${name.toLowerCase()}\n`)) ?? "";
  for (const name of BLOCKED_CRAWLERS) expect(group(name), name).toMatch(/^Disallow: \/$/m);
  // Search engines and assistants read the games, and link previews their pictures too.
  for (const name of [...SEARCH_ENGINES, ...AI_ASSISTANTS, ...LINK_PREVIEWS]) {
    expect(group(name), name).toMatch(/^Allow: \/$/m);
    expect(group(name), name).not.toMatch(/^Disallow: \/(games|series\/)?$/m);
  }
  const pictures = /^Disallow: \/\*opengraph-image$/m;
  expect(group("Googlebot")).toMatch(pictures);
  expect(group("WhatsApp")).not.toMatch(pictures);
  // Everyone else is asked to stay out of the catalogue.
  for (const path of ["games", "releases", "series/", "studios/", "search", "api/"])
    expect(group("*"), path).toMatch(new RegExp(`^Disallow: /${path}$`, "m"));
  expect(group("*")).toMatch(/^Allow: \/$/m);
  // Google Calendar reads players' calendars only where this lets it.
  expect(robots).not.toMatch(/releases\.ics|\.ics|^Disallow: \/u\/(\*\/?)?$/m);
});

test("Vercel refuses the crawlers the site refuses, and nobody else", () => {
  const { gptbot, claudebot, elevenlabs, ...welcome } = ua;
  for (const agent of [gptbot, claudebot, elevenlabs]) {
    expect(verdict("/games/hades", agent), agent).toBe("deny");
    expect(verdict("/robots.txt", agent), agent).toBeUndefined();
  }
  for (const agent of [...Object.values(welcome), ...phones, ...strangers])
    for (const path of ["/", "/daily", "/community", "/shelves", "/u/ana", "/robots.txt"])
      expect(verdict(path, agent), `${agent} ${path}`).toBeUndefined();
  // Those nobody knows, and Meta's search crawler, read the catalogue one page at a time, day and
  // night, and keep the database awake.
  const { metaSearch, ...others } = welcome;
  const picture = "/games/hades/opengraph-image";
  const catalogue = ["/games", "/games/hades", "/games/hades.md", picture, "/api/v1/games"];
  const lists = [
    "/series/portal",
    "/games-like/hades",
    "/studios/valve",
    "/releases",
    "/releases/2027-01",
    "/search",
  ];
  for (const agent of [metaSearch, ...strangers])
    for (const path of [...catalogue, ...lists, "/u/ana/opengraph-image"])
      expect(verdict(path, agent), `${agent} ${path}`).toBe("deny");
  // Everyone else reads it, and the apps that show link previews get their pictures.
  for (const agent of [...Object.values(others), ...phones])
    for (const path of catalogue) expect(verdict(path, agent), `${agent} ${path}`).toBeUndefined();
});

// Programs that copy the site while posing as a browser say they clicked a link of ours, but no
// browser's click looks like theirs (lib/crawlers.ts). They get a small page that costs nothing.
const CLICK = {
  "sec-fetch-mode": "navigate",
  "sec-fetch-dest": "document",
  "sec-fetch-site": "same-origin",
};
const CHECK = /<title>Just a moment/;

test("clicks that no browser makes get the browser check, not the page", async ({ request }) => {
  const ask = async (path: string, headers: Record<string, string> = {}) =>
    request.get(path, { headers: { ...CLICK, ...headers }, maxRedirects: 0 });

  for (const path of ["/", "/games/hades", "/games?genre=rpg", "/sign-in?next=/games/hades"]) {
    const answer = await ask(path);
    expect(answer.status(), path).toBe(200);
    expect(await answer.text(), path).toMatch(CHECK);
    expect((await answer.body()).length, path).toBeLessThan(5000);
    // Neither browsers nor Vercel may keep it as if it were the page.
    expect(answer.headers()["cache-control"], path).toBe("no-store");
  }
  // What a real browser or a player sends gets the page.
  const real: Record<string, string>[] = [
    { "service-worker-navigation-preload": "true" },
    { "sec-fetch-site": "cross-site" },
    { "sec-fetch-site": "none" },
    { cookie: "a=b; memcard-browser=1" },
    { cookie: "better-auth.session_token=x" },
    { cookie: "__Secure-better-auth.session_token=x" },
  ];
  for (const headers of real)
    expect(await (await ask("/games/hades", headers)).text(), JSON.stringify(headers)).toContain(
      "Hades",
    );
  // Files and the API aren't pages.
  for (const path of ["/robots.txt", "/covers/hades.webp", "/api/v1/games?limit=1"])
    expect((await ask(path)).headers()["content-type"], path).not.toContain("text/html");
});

/** Loads a page as a whole, the way a link does without scripts or in a new tab. */
const loadWhole = (page: Page, address: string) =>
  page.evaluate((to) => {
    location.href = to;
  }, address);

test("browsing never meets the check", async ({ page, context }) => {
  await page.goto("/games/hades");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const card = page.locator('main a[href^="/games/"]').first();
  const address = (await card.getAttribute("href")) ?? "";
  // In a new tab, then the same link in this one, then that page once more.
  const [tab] = await Promise.all([
    context.waitForEvent("page"),
    card.click({ modifiers: ["ControlOrMeta"] }),
  ]);
  await tab.waitForLoadState();
  await card.click();
  await expect(page).toHaveURL(new RegExp(`${address}$`));
  await page.reload();
  // The search box is a form: the browser loads its results as a page of their own.
  await page.goto("/community");
  await page.locator(".community-search-form input").fill("hades");
  await page.locator(".community-search-form input").press("Enter");
  await expect(page).toHaveURL(/community\?.*hades/);
  // Meeting it would have left its cookie.
  expect((await context.cookies()).map((c) => c.name)).not.toContain("memcard-browser");
});

test("a browser without a service worker passes the check by itself, once", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  const loads: string[] = [];
  page.on("request", (r) => {
    if (r.isNavigationRequest()) loads.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  await page.goto("/community");
  await loadWhole(page, "/games/hades?from=check");
  await expect(page.getByRole("heading", { level: 1, name: "Hades" })).toBeVisible();
  await expect(page).toHaveURL(/\/games\/hades\?from=check$/);
  expect(loads).toEqual(["GET /community", "GET /games/hades", "GET /games/hades"]);
  await loadWhole(page, "/games/celeste");
  await expect(page.getByRole("heading", { level: 1, name: "Celeste" })).toBeVisible();
  expect(loads.slice(3)).toEqual(["GET /games/celeste"]);
  // Back leads to the page, not to the check.
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Hades" })).toBeVisible();
  await context.close();
});

test("without cookies or scripts the check still lets people in", async ({ browser }) => {
  const noCookies = await browser.newContext({ serviceWorkers: "block" });
  await noCookies.addInitScript(() => {
    Object.defineProperty(document, "cookie", { get: () => "", set: () => {} });
  });
  const page = await noCookies.newPage();
  await page.goto("/community");
  for (const [path, name] of [
    ["/games?genre=rpg", "Browse"],
    ["/games/hades", "Hades"],
    ["/changelog", "What's new"],
  ] as const) {
    await loadWhole(page, path);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${path.replace("?", "\\?")}$`));
  }
  await noCookies.close();

  const noScripts = await browser.newContext({ javaScriptEnabled: false });
  const plain = await noScripts.newPage();
  await plain.goto("/games/hades");
  await plain.getByRole("contentinfo").getByRole("link", { name: "What's new" }).click();
  await expect(plain.getByRole("heading", { name: "Just a moment" })).toBeVisible();
  await plain.getByRole("button", { name: "Open the page" }).click();
  await expect(plain.getByRole("heading", { level: 1, name: "What's new" })).toBeVisible();
  await expect(plain).toHaveURL(/\/changelog$/);
  await noScripts.close();
});

test("the check is accessible, and its own address leads home", async ({ page, request }) => {
  await page.goto("/browser-check");
  await expect(page).toHaveURL(/\/$/);
  const html = await (await request.get("/games/hades", { headers: CLICK })).text();
  await page.goto("about:blank");
  // Without its script, which comes last, it stays for someone to read.
  await page.setContent(html.split("<script>")[0] ?? "");
  await expect(page.getByRole("button", { name: "Open the page" })).toBeVisible();
  await audit(page);
});
