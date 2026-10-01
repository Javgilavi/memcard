// Discover games on Steam (charts + SteamSpy) and import them, no API key needed.
//   pnpm catalogue:discover              charts + 1 SteamSpy page (~1,000 most-owned games)
//   pnpm catalogue:discover --pages 3    scan more of SteamSpy (a minute per extra page)
import { SteamProvider, syncCatalogue } from "@memcard/catalogue";
import { getDb } from "@memcard/db";

const pagesArg = process.argv.indexOf("--pages");
const steamSpyPages = pagesArg > -1 ? Number(process.argv[pagesArg + 1]) : 1;
const db = getDb();
const started = Date.now();
console.log(`Discovering games on Steam (${steamSpyPages} SteamSpy page(s))…`);
const result = await syncCatalogue(db, new SteamProvider({ steamSpyPages }), {
  onPage: (r) => process.stdout.write(`\r${r.games} games described, ${r.created} new`),
});
console.log(
  `\nDone in ${Math.round((Date.now() - started) / 1000)}s: ${result.games} games, ${result.created} new, ${result.pruned} removed`,
);
await db.close();
