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
    const started = performance.now();
    const problem = await test().then(
      (found) => (found === true ? null : String(found)),
      (error) => error.message,
    );
    // How long it took tells a page kept ready from one that had to wake the server up.
    const took = `${Math.round(performance.now() - started)} ms`;
    if (!problem) return console.log(`ok    ${took.padStart(8)}  ${name}`);
    if (attempt === 3) {
      failures++;
      return console.log(`FAIL  ${took.padStart(8)}  ${name}: ${problem}`);
    }
    await new Promise((wait) => setTimeout(wait, 5000));
  }
}

const describe = ({ status, text }) =>
  `${status}, ${text.length} characters: ${text.replace(/\s+/g, " ").slice(0, 160)}`;

/** The page itself, which always has the footer's links; the browser check doesn't. With that many games. */
const isPage = (answer, words, atLeast = 0) => {
  const isIt = answer.text.includes('href="/changelog"') && answer.text.includes(words);
  if (answer.status !== 200 || !isIt) return describe(answer);
  const games = new Set(answer.text.match(/href="\/games\/[a-z0-9-]+"/g)).size;
  return games >= atLeast || `only ${games} games`;
};

for (const [path, words, games] of [
  ["/", "memcard", 10],
  ["/games", "Browse", 20],
  ["/games/hades", "Hades", 5],
  ["/releases", "Release calendar", 10],
  ["/series/the-legend-of-zelda", "The Legend of Zelda", 2],
  ["/games-like/hades", "Games like Hades", 10],
  ["/studios/fromsoftware", "FromSoftware", 5],
  ["/shelves", "Shelves"],
  ["/checklists/100-games", "How many of these 100 games"],
  ["/community", "Community"],
  ["/daily", "Daily games"],
  ["/daily/past", "Past puzzles"],
  ["/search?q=zelda", "Zelda", 5],
  ["/sign-in", "Sign in"],
  ["/changelog", "What"],
  ["/install", "Get the app"],
])
  await check(`${path} opens`, async () => isPage(await get(path), words, games));

await check("a player's own pages send visitors to sign in", async () => {
  const answer = await get("/start");
  const to = answer.headers.location ?? "";
  return (answer.status === 307 && /\/sign-in\?next=/.test(to)) || `${describe(answer)} ${to}`;
});
await check("the database answers", async () => {
  const answer = await get("/api/v1/games?limit=1");
  return answer.status === 200 ? JSON.parse(answer.text).games.length === 1 : describe(answer);
});
await check("today's puzzle is there for everyone, without its answer", async () => {
  const puzzle = await get("/api/v1/daily");
  if (puzzle.status !== 200) return describe(puzzle);
  const { day, answer, coverSrc } = JSON.parse(puzzle.text);
  if (day !== new Date().toISOString().slice(0, 10) || answer !== null) return describe(puzzle);
  if (!coverSrc) return true;
  const { status, headers } = await get(coverSrc);
  return (status === 200 && headers["content-type"] === "image/webp") || `its cover: ${status}`;
});
await check("links have a picture, with the game's cover", async () => {
  const { status, headers, body } = await get("/games/hades/opengraph-image");
  // Words alone take 50 KB; a cover adds hundreds.
  return (
    (status === 200 && headers["content-type"] === "image/png" && body.length > 150_000) ||
    `${status} ${headers["content-type"]}, ${body.length} bytes`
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
// Vercel does this one (vercel.json), so only here can we tell that it works.
const called = (name) => `Mozilla/5.0 (compatible; ${name}/1.0; +https://example.com)`;
await check("programs nobody knows stay out of the catalogue", async () => {
  const headers = { "user-agent": called("MemcardTestBot") };
  for (const path of ["/games/hades", "/series/the-legend-of-zelda", "/api/v1/games?limit=1"]) {
    const answer = await get(path, headers);
    if (answer.status !== 403) return `${path}: ${describe(answer)}`;
  }
  const front = await get("/", headers);
  return front.status === 200 || `/: ${describe(front)}`;
});
for (const name of ["Googlebot", "bingbot", "OAI-SearchBot", "Discordbot"])
  await check(`${name} reads the catalogue`, async () =>
    isPage(await get("/games/hades", { "user-agent": called(name) }), "Hades", 5),
  );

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
