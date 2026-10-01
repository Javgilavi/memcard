import { IgdbProvider, lastSyncedAt, SteamProvider, syncCatalogue } from "@memcard/catalogue";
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

/**
 * Finds new and newly popular games on Steam and adds them, so the catalogue
 * grows without anyone adding games by hand. Needs no API key.
 */
export async function catalogueDiscover(db: Db) {
  const result = await syncCatalogue(db, new SteamProvider({ steamSpyPages: 2 }));
  console.log(`[catalogue-discover] ${result.games} games described, ${result.created} new`);
}
