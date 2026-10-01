import { IgdbProvider, lastSyncedAt, SteamProvider, syncCatalogue } from "@memcard/catalogue";
import { recomputeAllGameStats } from "@memcard/core";
import type { Db } from "@memcard/db";
import { syncAllAccounts } from "@memcard/integrations";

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

/** Re-reads every connected Steam and Riot account so diaries fill themselves. */
export async function accountsSync(db: Db) {
  const results = await syncAllAccounts(db, {
    steamApiKey: process.env.STEAM_API_KEY || undefined,
    riotApiKey: process.env.RIOT_API_KEY || undefined,
    secret: process.env.BETTER_AUTH_SECRET ?? "",
  });
  const failed = results.filter((r) => r.outcome.status !== "ok").length;
  console.log(`[accounts-sync] ${results.length} accounts, ${failed} need attention`);
}
