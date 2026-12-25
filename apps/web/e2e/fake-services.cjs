// Loaded into the e2e server (playwright.config.ts) to answer for services that tests never call:
// Vercel's file storage and Discord. What they're given goes in the outbox folder (e2e/outbox.ts).
const { mkdirSync, renameSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const realFetch = globalThis.fetch;

function keep(folder, what) {
  const dir = join(process.env.EMAIL_OUTBOX_DIR, folder);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`);
  writeFileSync(`${file}.part`, JSON.stringify(what));
  renameSync(`${file}.part`, file);
}

async function storage(request, { searchParams }) {
  const pathname = searchParams.get("pathname");
  keep("storage", {
    pathname,
    headers: Object.fromEntries(request.headers),
    data: Buffer.from(await request.arrayBuffer()).toString("base64"),
  });
  const address = `https://e2e.private.blob.vercel-storage.com/${pathname}`;
  return Response.json({ url: address, downloadUrl: address, pathname, etag: '"e2e"' });
}

/** Webhooks whose number ends in 0 have been deleted, and those that end in 1 are after one post. */
const usedUp = new Set();
async function discord(request, { pathname }) {
  const id = pathname.split("/").at(-2);
  if (id.endsWith("0") || usedUp.has(id))
    return Response.json({ message: "Unknown Webhook", code: 10015 }, { status: 404 });
  if (request.method === "GET") return Response.json({ id, name: "Captain Hook" });
  keep("discord", { webhook: id, message: await request.json() });
  if (id.endsWith("1")) usedUp.add(id);
  return Response.json({ id: "1" });
}

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const answer =
    url.hostname === "discord.com"
      ? discord
      : url.hostname === "vercel.com" && url.pathname.startsWith("/api/blob")
        ? storage
        : undefined;
  return answer ? answer(new Request(input, init), url) : realFetch(input, init);
};
