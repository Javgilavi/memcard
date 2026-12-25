// Which games belong together ("The Legend of Zelda"), from Wikidata. No API key, a few seconds.
// It's about the games already here: run it after pnpm catalogue:wikidata.
//   pnpm catalogue:series
import { syncSeries, WikidataProvider } from "@memcard/catalogue";
import { getDb } from "@memcard/db";

const db = getDb();
const started = Date.now();
console.log("Asking Wikidata which games are in a series…");
const endpoint = process.env.WIKIDATA_SPARQL_URL || undefined;
const result = await syncSeries(db, new WikidataProvider({ endpoint }));
console.log(
  `Done in ${Math.round((Date.now() - started) / 1000)}s: ${result?.games} games in ${result?.series} series.`,
);
const largest = result?.largest.map(({ name, games }) => `${name} (${games})`);
console.log(`The largest: ${largest?.join(", ")}.`);
await db.close();
