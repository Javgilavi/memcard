// Import every video game in Wikidata (~175,000, past and announced), no API key needed.
//   pnpm catalogue:wikidata                     all games
//   pnpm catalogue:wikidata --min-sitelinks 1   only games with a Wikipedia article (~59,000)
// Safe to re-run: existing games are updated, never duplicated, and richer
// sources (curated seed, IGDB, Steam) keep their descriptions.
import { syncCatalogue, WikidataProvider } from "@memcard/catalogue";
import { getDb } from "@memcard/db";

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const minSitelinks = Number(arg("--min-sitelinks") ?? 0);
const endpoint = arg("--endpoint") ?? process.env.WIKIDATA_SPARQL_URL ?? undefined;

const db = getDb();
const started = Date.now();
console.log(
  `Importing video games from Wikidata${minSitelinks ? ` (with ≥ ${minSitelinks} Wikipedia articles)` : ""}…`,
);
const wikidata = new WikidataProvider({ minSitelinks, endpoint });
const result = await syncCatalogue(db, wikidata, {
  onPage: (r) => process.stdout.write(`\r${r.games} games stored, ${r.created} new`),
});
console.log(
  `\nDone in ${Math.round((Date.now() - started) / 1000)}s: ${result.games} games, ${result.created} new, ${result.pruned} removed.`,
);
// For whoever keeps `WIKIDATA_GENRES`. The games are in already, so not knowing is no failure.
const unknown = await wikidata.unknownGenres().catch(() => []);
if (unknown.length > 0) {
  console.log("Genres we don't know, by how many games have no other:");
  for (const { id, name, games } of unknown) console.log(`  ${id}  ${name}  ${games}`);
}
console.log(
  "Next: pnpm catalogue:covers  (cover art and labels from Steam for games without them)",
);
await db.close();
