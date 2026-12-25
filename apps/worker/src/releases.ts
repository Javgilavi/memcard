// Bring the dates of games to come up to date with Steam, which knows about delays and exact days
// long before Wikidata does. No API key. Run it after pnpm catalogue:wikidata.
//   pnpm catalogue:releases
import { steamReleases } from "@memcard/catalogue";
import { refreshReleases } from "@memcard/core";
import { getDb } from "@memcard/db";

const db = getDb();
const started = Date.now();
console.log("Asking Steam when games come out…");
const { asked, known, changed } = await refreshReleases(db, steamReleases);
console.log(
  `Done in ${Math.round((Date.now() - started) / 1000)}s: ${changed} dates changed, of ${asked} games asked about (Steam knew ${known}).`,
);
await db.close();
