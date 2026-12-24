// Loaded into the e2e server (playwright.config.ts) in place of the part of Vercel that clears
// visitors' copies of pages. Each request to clear some becomes a line with their tags, for
// visitor-copies.spec.ts to read.
const { appendFileSync } = require("node:fs");

const purge = {
  dangerouslyDeleteByTag: async (tags) =>
    appendFileSync(".e2e-cleared-copies.log", `${[tags].flat().join(" ")}\n`),
};
// Where @vercel/functions looks for what Vercel offers the request it's answering.
globalThis[Symbol.for("@vercel/request-context")] = { get: () => ({ purge }) };
