#!/usr/bin/env node
// Does the live site work, and is it closed to programs that copy it? Reads public pages only, so it
// can run anywhere: GitHub does after every deployment and once a day (.github/workflows/live-check.yml).
//
//   node scripts/check-live.mjs https://thememcard.com

import * as http from "node:http";
import * as https from "node:https";

const site = new URL(process.argv[2] ?? "https://thememcard.com").origin;
const { request } = site.startsWith("https:") ? https : http;
const AGENT = "Mozilla/5.0 (compatible; memcard-live-check/1.0)";

/** One GET without following redirects. `fetch` would overwrite the sec-fetch headers. */
const get = (path, headers = {}) =>
  new Promise((resolve, reject) => {
    const asked = request(
      new URL(path, site),
      { headers: { "user-agent": AGENT, ...headers }, timeout: 30_000 },
      (answer) => {
        const parts = [];
        answer.on("data", (part) => parts.push(part));
        answer.on("error", reject);
        answer.on("end", () => {
          const body = Buffer.concat(parts);
          resolve({ status: answer.statusCode, headers: answer.headers, body, text: String(body) });
        });
      },
    );
    asked.on("timeout", () => asked.destroy(new Error("no answer in 30 seconds")));
    asked.on("error", reject);
    asked.end();
  });

let failures = 0;
/** Tries `test` three times, some seconds apart: a new version takes a moment to reach everyone. */
async function check(name, test) {
  for (let attempt = 1; ; attempt++) {
    const problem = await test().then(
      (found) => (found === true ? null : String(found)),
      (error) => error.message,
    );
    if (!problem) return console.log(`ok    ${name}`);
    if (attempt === 3) {
      failures++;
      return console.log(`FAIL  ${name}: ${problem}`);
    }
    await new Promise((wait) => setTimeout(wait, 5000));
  }
}

const describe = ({ status, text }) =>
  `${status}, ${text.length} characters: ${text.replace(/\s+/g, " ").slice(0, 160)}`;

/** The page itself, which always has the footer's links; the browser check doesn't. */
const isPage = (answer, words) =>
  (answer.status === 200 &&
    answer.text.includes('href="/changelog"') &&
    answer.text.includes(words)) ||
  describe(answer);

for (const [path, words] of [
  ["/", "memcard"],
  ["/games", "Browse"],
  ["/games/hades", "Hades"],
  ["/community", "Community"],
  ["/search?q=zelda", "Zelda"],
  ["/sign-in", "Sign in"],
  ["/changelog", "What"],
])
  await check(`${path} opens`, async () => isPage(await get(path), words));

await check("the database answers", async () => {
  const answer = await get("/api/v1/games?limit=1");
  return answer.status === 200 ? JSON.parse(answer.text).games.length === 1 : describe(answer);
});
await check("links have a picture", async () => {
  const { status, headers } = await get("/games/hades/opengraph-image");
  return (
    (status === 200 && headers["content-type"] === "image/png") ||
    `${status} ${headers["content-type"]}`
  );
});
await check("search engines find the sitemap", async () => {
  const robots = await get("/robots.txt");
  if (!robots.text.includes(`${site}/sitemap-index.xml`)) return describe(robots);
  const index = await get("/sitemap-index.xml");
  return index.text.includes("<sitemapindex") || describe(index);
});
await check("AI-training crawlers are refused", async () => {
  const answer = await get("/games/hades", { "user-agent": "GPTBot/1.2" });
  return answer.status === 403 || describe(answer);
});

// A page load that claims to be a click on one of our links, but isn't a browser's (lib/crawlers.ts).
const click = {
  "sec-fetch-mode": "navigate",
  "sec-fetch-dest": "document",
  "sec-fetch-site": "same-origin",
};
for (const path of ["/", "/games/hades", "/games/celeste?live-check=1"]) {
  await check(`${path}: a program posing as a browser gets the browser check`, async () => {
    const answer = await get(path, click);
    return (answer.status === 200 && answer.text.includes("memcard-browser=1")) || describe(answer);
  });
  // The check must never be kept as if it were the page.
  await check(`${path}: everyone else still gets the page`, async () =>
    isPage(await get(path), "memcard"),
  );
  await check(`${path}: so does a browser`, async () =>
    isPage(await get(path, { ...click, "service-worker-navigation-preload": "true" }), "memcard"),
  );
}
await check("visitors share copies of pages", async () => {
  await get("/games/hades");
  const { headers } = await get("/games/hades");
  const copy = headers["x-vercel-cache"];
  return copy === undefined || ["HIT", "STALE"].includes(copy) || `x-vercel-cache: ${copy}`;
});

console.log(failures ? `\n${failures} failed` : "\nThe live site is fine.");
process.exit(failures ? 1 : 0);
