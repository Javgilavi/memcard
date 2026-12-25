// Full catalogue import. Uses IGDB when credentials are set, otherwise the seed catalogue.
//   pnpm catalogue:import          IGDB if configured, else seed
//   pnpm catalogue:import --seed   always the seed catalogue
import { IgdbProvider, SeedProvider, syncCatalogue, syncSeries } from "@memcard/catalogue";
import { getDb } from "@memcard/db";

const db = getDb();
const useSeed = process.argv.includes("--seed");
const provider = (!useSeed && IgdbProvider.fromEnv()) || new SeedProvider();

console.log(`Importing from ${provider.name}…`);
const started = Date.now();
const result = await syncCatalogue(db, provider, {
  onPage: (r) => process.stdout.write(`\r${r.games} games (${r.created} new)`),
});
console.log(
  `\nDone in ${Math.round((Date.now() - started) / 1000)}s: ${result.games} games, ` +
    `${result.created} new, ${result.linked} parents linked`,
);
await syncSeries(db, provider);
await db.close();
