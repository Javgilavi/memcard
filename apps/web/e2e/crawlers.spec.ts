import { expect, test } from "@playwright/test";

// Training and SEO crawlers are turned away; AI assistants and search engines are welcome
// (lib/crawlers.ts, proxy.ts, app/robots.ts).
const ua = {
  gptbot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
  claudebot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
  chatgptUser:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
  claudeUser:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
  perplexity:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
  googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
};

test("training crawlers get a 403 everywhere but robots.txt", async ({ request }) => {
  for (const agent of [ua.gptbot, ua.claudebot]) {
    const page = await request.get("/games/hades", { headers: { "user-agent": agent } });
    expect(page.status()).toBe(403);
    expect(await page.text()).toContain("robots.txt");
    expect((await request.get("/", { headers: { "user-agent": agent } })).status()).toBe(403);
    expect((await request.get("/robots.txt", { headers: { "user-agent": agent } })).status()).toBe(
      200,
    );
  }
});

test("AI assistants and search engines read game pages", async ({ request }) => {
  for (const agent of [ua.chatgptUser, ua.claudeUser, ua.perplexity, ua.googlebot]) {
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
