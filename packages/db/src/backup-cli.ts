import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { makeBackup, restoreBackup } from "./backup.ts";
import { createDb } from "./index.ts";

/**
 * Copies by hand (the site makes one a day where it runs on Vercel), of the DATABASE_URL given.
 *
 *   pnpm db:backup [file]     what players made, into a file: memcard-<day>.sql.gz
 *   pnpm db:restore <file>    back into an empty database that has the migrations
 */
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const [, , command, name] = process.argv;
/** From where the command was typed, not from this package. */
const path = (file: string) => resolve(process.env.INIT_CWD ?? ".", file);

const db = createDb(url, { max: 1 });
try {
  if (command === "restore") {
    if (!name) throw new Error("Say which file: pnpm db:restore memcard-2027-01-01.sql.gz");
    await restoreBackup(db, readFileSync(path(name)));
    console.log(`${name} is in the database.`);
  } else {
    const { file, players } = await makeBackup(db);
    const to = path(name ?? `memcard-${new Date().toISOString().slice(0, 10)}.sql.gz`);
    // It has everyone's email in it: only for whoever makes it.
    writeFileSync(to, file, { mode: 0o600 });
    console.log(`${players} players, ${(file.length / 1024).toFixed(0)} KB: ${to}`);
  }
} finally {
  await db.close();
}
