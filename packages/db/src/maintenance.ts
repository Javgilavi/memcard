import postgres from "postgres";

/**
 * Database upkeep for small plans: past 1 GB, Neon's free plan refuses whatever adds data.
 *
 *   tsx src/maintenance.ts size      the database's size, its largest tables (8, or as many as you
 *                                    say: size 20), and since when it's awake
 *   tsx src/maintenance.ts compact   rewrite every table without its dead rows
 *
 * Postgres keeps the old copy of every updated or deleted row until VACUUM, and
 * even then the files don't shrink: the space is reused, never returned. Catalogue
 * imports used to rewrite every game on each run, so the files grew to several times
 * the live data. `compact` (VACUUM FULL, table by table) gives that space back. It
 * locks each table while copying it (seconds for the catalogue) and needs room for
 * one copy at a time, so it goes smallest first: each table it shrinks makes room
 * for the next. A table it can't copy is left as it was.
 */

type Sql = ReturnType<typeof postgres>;

interface TableSize {
  name: string;
  bytes: number;
  dead: number;
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

async function databaseBytes(sql: Sql) {
  const [row] = await sql<
    { bytes: string }[]
  >`select pg_database_size(current_database()) as bytes`;
  return Number(row?.bytes ?? 0);
}

async function tables(sql: Sql): Promise<TableSize[]> {
  const rows = await sql<{ name: string; bytes: string; dead: string }[]>`
    select c.relname as name, pg_total_relation_size(c.oid) as bytes,
           coalesce(s.n_dead_tup, 0) as dead
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      left join pg_stat_user_tables s on s.relid = c.oid
     where n.nspname = 'public' and c.relkind = 'r'
     order by pg_total_relation_size(c.oid) desc`;
  return rows.map((r) => ({ name: r.name, bytes: Number(r.bytes), dead: Number(r.dead) }));
}

/** When Postgres last started. A host that lets it sleep starts it again on waking. */
async function awakeSince(sql: Sql) {
  const [row] = await sql<{ since: Date }[]>`select pg_postmaster_start_time() as since`;
  return row?.since.toISOString().slice(0, 16).replace("T", " ") ?? "unknown";
}

export async function printSize(sql: Sql, top = 8) {
  const list = await tables(sql);
  console.log(
    `Database: ${mb(await databaseBytes(sql))}, awake since ${await awakeSince(sql)} UTC`,
  );
  for (const t of list.slice(0, top)) {
    console.log(`  ${t.name.padEnd(28)} ${mb(t.bytes).padStart(9)}  ${t.dead} dead rows`);
  }
}

export async function compact(sql: Sql) {
  const before = await databaseBytes(sql);
  const list = (await tables(sql)).reverse();
  for (const t of list) {
    try {
      await sql.unsafe(`vacuum (full, analyze) "${t.name.replaceAll('"', '""')}"`);
    } catch (error) {
      console.warn(`  ${t.name}: left as it was (${(error as Error).message})`);
    }
  }
  const after = await databaseBytes(sql);
  console.log(`Compacted: ${mb(before)} → ${mb(after)}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const [, , command, tables] = process.argv;
    if (command === "compact") await compact(sql);
    await printSize(sql, tables === undefined ? undefined : Number(tables));
  } finally {
    await sql.end();
  }
}
