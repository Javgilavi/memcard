// Loaded into the e2e server (playwright.config.ts) to answer for Vercel's file storage, which tests
// never call. What it's given to keep goes in the outbox folder, with how (e2e/outbox.ts).
const { mkdirSync, renameSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname !== "vercel.com" || !url.pathname.startsWith("/api/blob"))
    return realFetch(input, init);
  const request = new Request(input, init);
  const pathname = url.searchParams.get("pathname");
  const kept = {
    pathname,
    headers: Object.fromEntries(request.headers),
    data: Buffer.from(await request.arrayBuffer()).toString("base64"),
  };
  const dir = join(process.env.EMAIL_OUTBOX_DIR, "storage");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${Date.now()}.json`);
  writeFileSync(`${file}.part`, JSON.stringify(kept));
  renameSync(`${file}.part`, file);
  const address = `https://e2e.private.blob.vercel-storage.com/${pathname}`;
  return Response.json({ url: address, downloadUrl: address, pathname, etag: '"e2e"' });
};
