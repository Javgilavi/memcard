import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { type AddressInfo, createServer } from "node:net";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

/**
 * A quiet site sleeps. The first visit after a while waits for a server to start and load what the
 * page needs, and for the database too if the page asks it something, so it had better be little.
 */
test.skip(({ isMobile }) => isMobile, "No browser here: once is enough.");

test("a visitor's page wakes neither the database nor what draws pictures", async () => {
  // Something that listens where the database would, to see whether anyone calls.
  let calls = 0;
  const database = createServer((socket) => {
    calls++;
    socket.destroy();
  }).listen(0);
  const { port } = database.address() as AddressInfo;

  // A server that has just started.
  const site = "http://localhost:3990";
  const server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-p", "3990"],
    {
      env: {
        ...process.env,
        BETTER_AUTH_URL: site,
        DATABASE_URL: `postgres://nobody:nothing@127.0.0.1:${port}/none`,
      },
      stdio: "ignore",
    },
  );
  try {
    const status = async (path: string) => (await fetch(site + path)).status;
    await expect.poll(() => status("/robots.txt").catch(() => 0)).toBe(200);
    for (const path of [
      "/sign-in",
      "/sign-up",
      "/changelog",
      "/roadmap",
      "/guidelines",
      "/privacy",
      "/install",
    ])
      expect(await status(path), path).toBe(200);
    expect(calls, "calls to the database").toBe(0);
    // On Linux a process says what it has loaded. libvips, 19 MB, is what reads covers for `sharp`.
    const loaded = `/proc/${server.pid}/maps`;
    if (existsSync(loaded)) expect(readFileSync(loaded, "utf8")).not.toContain("vips");
  } finally {
    server.kill();
    database.close();
  }
});

test("a page and the API keep one answer between them, by its name", async ({ request }) => {
  // Each has its own compiled copy of the code, as every deployment does: if they find each other's
  // answers, so does the next version of the site.
  const list = "platform=switch&sort=title";
  expect((await request.get(`/games?${list}`)).status()).toBe(200);
  const answer = await (await request.get(`/api/v1/games?${list}&limit=30`)).json();
  expect(answer.games.length).toBeGreaterThan(5);

  const folder = ".next/cache/fetch-cache";
  const kept = readdirSync(folder)
    .map((name) => JSON.parse(readFileSync(join(folder, name), "utf8")))
    .filter(({ data }) => data?.body === JSON.stringify(answer));
  expect(kept).toHaveLength(1);
});

test("only what draws pictures carries the covers, and it carries all it needs", () => {
  const app = ".next/server/app";
  const traces = readdirSync(app, { recursive: true, encoding: "utf8" });
  const filesOf = (trace: string): string[] =>
    JSON.parse(readFileSync(join(app, trace), "utf8")).files;

  const pictures = traces.filter((name) =>
    /(opengraph-image|story)\/route\.js\.nft\.json$/.test(name),
  );
  expect(pictures.length).toBeGreaterThan(9);
  for (const picture of pictures) {
    const files = filesOf(picture);
    for (const needed of ["public/covers/hades.webp", "fonts/Inter-Bold.ttf", "sharp-libvips"])
      expect(
        files.some((file) => file.includes(needed)),
        `${picture}: ${needed}`,
      ).toBe(true);
  }

  const pages = traces.filter((name) => name.endsWith("page.js.nft.json"));
  expect(pages.length).toBeGreaterThan(30);
  const withCovers = pages.filter((page) =>
    filesOf(page).some((file) => file.includes("/covers/")),
  );
  expect(withCovers).toEqual([]);
});
