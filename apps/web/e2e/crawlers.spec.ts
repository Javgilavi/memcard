import { readFileSync } from "node:fs";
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
