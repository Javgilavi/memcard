// Fill in cover art, summaries, genres and labels from Steam for games that have a
// Steam page but lack them (e.g. after pnpm catalogue:wikidata). No API key.
//   pnpm catalogue:covers                 every such game, most notable first (~20 min per 100k)
//   pnpm catalogue:covers --limit 2000    just the top 2,000
import { enrichFromSteam } from "@memcard/catalogue";
import { getDb } from "@memcard/db";

const i = process.argv.indexOf("--limit");
const limit = i > -1 ? Number(process.argv[i + 1]) : undefined;
const db = getDb();
const started = Date.now();
console.log("Adding cover art and labels from Steam…");
const result = await enrichFromSteam(db, {
  limit,
  onBatch: (r) => process.stdout.write(`\r${r.checked} checked, ${r.filled} filled in`),
});
console.log(
  `\nDone in ${Math.round((Date.now() - started) / 1000)}s: ${result.filled} of ${result.checked} games filled in, ${result.removed} removed (software or adult-only).`,
);
await db.close();
