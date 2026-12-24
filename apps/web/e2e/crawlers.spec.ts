import { readFileSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { BLOCKED_CRAWLERS, isBlockedCrawler } from "../src/lib/crawlers";

// Training and SEO crawlers are turned away; AI assistants and search engines are welcome
// (lib/crawlers.ts, vercel.json, proxy.ts, app/robots.ts).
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
  metaSearch:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 (compatible; meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))",
};

type Condition = { type: "header" | "cookie"; key: string; value?: string };
type Rule = {
  src: string;
  methods?: string[];
  has?: Condition[];
  missing?: Condition[];
  mitigate: { action: string };
};
const { routes } = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as {
  routes: Rule[];
};

/** What Vercel does with a request before it reaches the site: the first rule that fits. */
function verdict(address: string, headers: IncomingHttpHeaders, method = "GET") {
  const path = new URL(address, "http://localhost").pathname;
  const cookies = new Map(
    (headers.cookie ?? "").split("; ").map((c) => [c.split("=")[0], c] as const),
  );
  const holds = ({ type, key, value }: Condition) => {
    const found = type === "cookie" ? cookies.get(key) : headers[key];
    return found !== undefined && (!value || new RegExp(`^(?:${value})$`).test(String(found)));
  };
  return routes.find(
    (rule) =>
      new RegExp(`^(?:${rule.src})$`).test(path) &&
      (!rule.methods || rule.methods.includes(method)) &&
      (rule.has ?? []).every(holds) &&
      !(rule.missing ?? []).some(holds),
  )?.mitigate.action;
}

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
  const names = BLOCKED_CRAWLERS.join("|");
  for (const file of ["vercel.json", "src/proxy.ts", "../../deploy/Caddyfile"])
    expect(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), file).toContain(
      `(${file.endsWith("Caddyfile") ? "" : "?:"}${names})`,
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
  const blocked = groups.find((g) => /User-Agent: GPTBot/i.test(g)) ?? "";
  expect(blocked).toMatch(/Disallow: \/$/m);
  expect(blocked).not.toMatch(/PerplexityBot|ChatGPT-User|Claude-User/);
  const assistants = groups.find((g) => /User-Agent: ChatGPT-User/i.test(g)) ?? "";
  expect(assistants).toMatch(/User-Agent: Claude-User/i);
  expect(assistants).toMatch(/User-Agent: PerplexityBot/i);
  expect(assistants).toMatch(/Allow: \/$/m);
  expect(assistants).not.toMatch(/Disallow: \/$/m);
});

test("Vercel refuses the crawlers the site refuses, and nobody else", () => {
  const { gptbot, claudebot, elevenlabs, ...welcome } = ua;
  for (const agent of [gptbot, claudebot, elevenlabs]) {
    expect(verdict("/games/hades", { "user-agent": agent }), agent).toBe("deny");
    expect(verdict("/robots.txt", { "user-agent": agent }), agent).toBeUndefined();
  }
  for (const agent of Object.values(welcome))
    for (const path of ["/", "/games/hades", "/community?game=hades", "/robots.txt"])
      expect(verdict(path, { "user-agent": agent }), `${agent} ${path}`).toBeUndefined();
  // Share pictures are for the apps that show link previews; robots.txt says so.
  const picture = "/games/hades/opengraph-image";
  expect(verdict(picture, { "user-agent": ua.metaSearch })).toBe("deny");
  for (const agent of [ua.facebook, ua.whatsapp, ua.discord])
    expect(verdict(picture, { "user-agent": agent }), agent).toBeUndefined();
});

// Someone who clicks a link of ours never asks for the whole page the way a copying program does:
// the page fetches the next one itself, or its service worker adds a header (public/sw.js). So
// Vercel checks only requests that claim to be such a click and carry neither.
test("Vercel checks clicks that no browser makes, and never a browser's own", async ({
  browser,
  baseURL,
}) => {
  const seen: { address: string; headers: IncomingHttpHeaders }[] = [];
  // Between the browser and the site, to see each request exactly as Vercel would.
  const recorder = createServer((asked, answer) => {
    if (asked.headers["sec-fetch-dest"] === "document" || asked.headers.rsc)
      seen.push({ address: asked.url ?? "", headers: asked.headers });
    const passed = httpRequest(
      new URL(asked.url ?? "/", baseURL),
      { method: asked.method, headers: asked.headers },
      (response) => {
        answer.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(answer);
      },
    );
    passed.on("error", () => answer.destroy());
    asked.pipe(passed);
  });
  await new Promise<void>((ready) => recorder.listen(0, ready));
  const site = `http://localhost:${(recorder.address() as AddressInfo).port}`;
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(`${site}/games/hades`);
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
    await expect(page).toHaveURL(`${site}${address}`);
    await page.reload();
    // The search box is a form: the browser loads its results as a page of their own.
    await page.goto(`${site}/community`);
    await page.locator(".community-search-form input").fill("hades");
    await page.locator(".community-search-form input").press("Enter");
    await expect(page).toHaveURL(/community\?.*hades/);
  } finally {
    await context.close();
    recorder.closeAllConnections();
    recorder.close();
  }

  const clicks = seen.filter(({ headers }) => headers["sec-fetch-site"] === "same-origin");
  expect(clicks.length).toBeGreaterThan(3);
  for (const { address, headers } of seen)
    expect(verdict(address, headers), `${address} ${JSON.stringify(headers)}`).toBeUndefined();

  const whole = clicks.find(({ headers }) => headers["sec-fetch-dest"] === "document");
  expect(whole).toBeDefined();
  const { "service-worker-navigation-preload": _, ...copied } = whole?.headers ?? {};
  for (const path of ["/", "/games/hades", "/community?game=hades", "/sign-in?next=/games/hades"])
    expect(verdict(path, copied), path).toBe("challenge");
  // Players who are signed in are never checked, whatever their browser sends.
  for (const name of ["better-auth.session_token", "__Secure-better-auth.session_token"])
    expect(verdict("/games/hades", { ...copied, cookie: `a=b; ${name}=x` })).toBeUndefined();
  expect(verdict("/api/auth/get-session", copied)).toBeUndefined();
  expect(verdict("/games/hades", { ...copied, "sec-fetch-site": "cross-site" })).toBeUndefined();
  expect(verdict("/games/hades", { ...copied, "sec-fetch-site": "none" })).toBeUndefined();
});
