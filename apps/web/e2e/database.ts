import { existsSync } from "node:fs";
import { createDb } from "@memcard/db";
import { users } from "@memcard/db/schema";
import { eq } from "drizzle-orm";

// The same .env the app reads (CI sets DATABASE_URL itself).
const rootEnv = new URL("../../../.env", import.meta.url);
if (!process.env.DATABASE_URL && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

/**
 * Makes a freshly signed-up player a moderator. There's no screen for that on
 * purpose (it's done in the database), so the test does the same.
 */
export async function makeModerator(handle: string) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = createDb(url, { max: 1 });
  try {
    await db.update(users).set({ role: "admin" }).where(eq(users.handle, handle));
  } finally {
    await db.close();
  }
}
