import { getDb } from "@memcard/db";
import { PgBoss } from "pg-boss";
import {
  accountsSync,
  catalogueCovers,
  catalogueDiscover,
  catalogueReleases,
  catalogueSeries,
  catalogueSync,
  catalogueWikidata,
  gameStats,
} from "./jobs.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const db = getDb();
const boss = new PgBoss(url);
boss.on("error", (error) => console.error("[worker]", error));
await boss.start();

const jobs = [
  { name: "catalogue-discover", cron: "0 3 * * *", run: () => catalogueDiscover(db) },
  { name: "catalogue-wikidata", cron: "0 4 * * 0", run: () => catalogueWikidata(db) },
  { name: "catalogue-series", cron: "15 4 * * 0", run: () => catalogueSeries(db) },
  { name: "catalogue-releases", cron: "20 4 * * *", run: () => catalogueReleases(db) },
  { name: "catalogue-covers", cron: "30 4 * * *", run: () => catalogueCovers(db) },
  { name: "catalogue-sync", cron: "30 3 * * *", run: () => catalogueSync(db) },
  { name: "game-stats", cron: "15 * * * *", run: () => gameStats(db) },
  { name: "accounts-sync", cron: "40 */6 * * *", run: () => accountsSync(db) },
];

for (const job of jobs) {
  await boss.createQueue(job.name);
  await boss.schedule(job.name, job.cron, null, { tz: "UTC" });
  await boss.work(job.name, async () => job.run());
}
console.log(`[worker] running: ${jobs.map((j) => `${j.name} (${j.cron})`).join(", ")}`);

async function shutdown() {
  await boss.stop({ graceful: true });
  await db.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
