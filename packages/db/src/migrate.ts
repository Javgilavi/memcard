import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "./index.ts";

export const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

export async function runMigrations(url: string) {
  const db = createDb(url, { max: 1 });
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await db.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const variable = process.argv.includes("--test") ? "TEST_DATABASE_URL" : "DATABASE_URL";
  const url = process.env[variable];
  if (!url) throw new Error(`${variable} is not set`);
  await runMigrations(url);
  console.log("Migrations applied");
}
