import { attachDatabasePool } from "@vercel/functions/db-connections";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

export { schema };

/**
 * Connections on Vercel, where nearly every request has to open its own: the function sleeps in
 * between, and opening one costs more processor time than most queries. A few are enough, because
 * queries queue up on an open connection without waiting for each other's answers. The function
 * can't sleep until they close, and the free plan counts that time, so they close right away.
 */
const VERCEL_POOL = { max: 3, idle_timeout: 0.5 };

export function createDb(url: string, options: { max?: number; serverless?: boolean } = {}) {
  const client = postgres(url, {
    max: 10,
    // Give up on a database that doesn't answer well before the visitor does (default 30).
    connect_timeout: 10,
    ...(options.serverless ? VERCEL_POOL : {}),
    ...(options.max ? { max: options.max } : {}),
    onnotice: () => {},
    // Transaction-mode poolers (Neon's "-pooler" host) can't keep named prepared statements.
    prepare: !url.includes("-pooler."),
  });
  // Vercel freezes a function between requests. A connection left open is cut meanwhile by the
  // other side, and the next query on it fails (CONNECTION_CLOSED, ETIMEDOUT). This keeps the
  // function awake just long enough for unused connections to close. Does nothing elsewhere.
  if (options.serverless) attachDatabasePool(client);
  const db = drizzle(client, { schema, casing: "snake_case" });
  return Object.assign(db, { close: () => client.end() });
}

export type Db = ReturnType<typeof createDb>;
/** A database handle or an open transaction; core functions accept either. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

let shared: Db | undefined;

/** Process-wide connection pool, created on first use from DATABASE_URL. */
export function getDb(): Db {
  if (!shared) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
    shared = createDb(url, { serverless: Boolean(process.env.VERCEL) });
  }
  return shared;
}
