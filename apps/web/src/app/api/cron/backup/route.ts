import { getDb } from "@memcard/db";
import { daysKept, makeBackup } from "@memcard/db/backup";
import { NextResponse } from "next/server";
import { fromScheduler } from "@/lib/scheduler";

export const maxDuration = 60;

/** What connecting a Blob store to the project on Vercel sets, one or the other. */
const STORE = process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN;

/**
 * Every day (vercel.json), a copy of what players made goes to a private Blob store of the project,
 * which deletes it after a month: docs/deploy.md, "Backups". An own server makes its own.
 */
export async function GET(request: Request) {
  if (!fromScheduler(request)) return new NextResponse("Unauthorized", { status: 401 });
  if (!STORE)
    return NextResponse.json({ skipped: "no place to keep backups here" }, { status: 503 });
  const { file, players } = await makeBackup(getDb());
  const { put } = await import("@vercel/blob");
  const days = daysKept(file.length);
  // A second one on the same day replaces the first.
  await put(`backups/memcard-${new Date().toISOString().slice(0, 10)}.sql.gz`, file, {
    access: "private",
    allowOverwrite: true,
    contentType: "application/gzip",
    ttlDays: days,
  });
  const kilobytes = Math.ceil(file.length / 1024);
  console.log(`[backup] ${players} players, ${kilobytes} KB, kept for ${days} days`);
  return NextResponse.json({ players, kilobytes, days });
}
