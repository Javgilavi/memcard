import { IgdbProvider, lastSyncedAt, syncCatalogue } from "@memcard/catalogue";
import { recomputeAllGameStats } from "@memcard/core";
import type { Db } from "@memcard/db";

/** Pulls IGDB changes since the last sync. Does nothing without credentials. */
export async function catalogueSync(db: Db) {
  const igdb = IgdbProvider.fromEnv();
  if (!igdb) {
    console.log("[catalogue-sync] skipped: TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET not set");
    return;
  }
  const since = await lastSyncedAt(db, igdb.name);
  const result = await syncCatalogue(db, igdb, { updatedSince: since ?? undefined });
  console.log(
    `[catalogue-sync] ${result.games} games, ${result.created} new, ${result.linked} linked`,
  );
}

/** Repairs any drift in the per-game aggregates. */
export async function gameStats(db: Db) {
  const n = await recomputeAllGameStats(db);
  console.log(`[game-stats] recomputed ${n} games`);
}
