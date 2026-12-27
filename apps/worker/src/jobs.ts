import {
  enrichFromSteam,
  IgdbProvider,
  lastSyncedAt,
  SteamProvider,
  steamReleases,
  steamSales,
  syncCatalogue,
  syncSeries,
  WikidataProvider,
} from "@memcard/catalogue";
import {
  checkSales,
  recomputeAllGameStats,
  refreshReleases,
  tellBadgesEarnedMeanwhile,
  tellMonthEnded,
  tellRecommenders,
  tellReleases,
  tellYearEnded,
} from "@memcard/core";
import type { Db } from "@memcard/db";
import { playersWithNews, serverSecrets, syncDueAccounts } from "@memcard/integrations";

const wikidata = () =>
  new WikidataProvider({ endpoint: process.env.WIKIDATA_SPARQL_URL || undefined });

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

/**
 * Every video game in Wikidata, refreshed weekly: new announcements, dates
 * that firm up, platforms added. Takes about three minutes for ~175,000 games.
 */
export async function catalogueWikidata(db: Db) {
  const result = await syncCatalogue(db, wikidata());
  console.log(`[catalogue-wikidata] ${result.games} games, ${result.created} new`);
}

/** Which of them belong together. */
export async function catalogueSeries(db: Db) {
  const result = await syncSeries(db, wikidata());
  console.log(`[catalogue-series] ${result?.games} games in ${result?.series} series`);
}

/** Cover art and labels from Steam for games still without them, a slice per day. */
export async function catalogueCovers(db: Db) {
  const result = await enrichFromSteam(db, { limit: 20_000 });
  console.log(`[catalogue-covers] ${result.filled} of ${result.checked} games filled in`);
}

/** The dates of games to come, as Steam has them today. */
export async function catalogueReleases(db: Db) {
  const result = await refreshReleases(db, steamReleases);
  console.log(`[catalogue-releases] ${result.changed} of ${result.asked} dates changed`);
}

/**
 * Re-reads every connected Steam and Riot account so diaries fill themselves. Then says who played
 * what was recommended to them, which games someone was waiting for are out and which are on sale,
 * in the first days of a month or a year, whose last one is ready to look back on, and who earned a badge.
 */
export async function accountsSync(db: Db) {
  const { results } = await syncDueAccounts(db, {
    steamApiKey: process.env.STEAM_API_KEY || undefined,
    riotApiKey: process.env.RIOT_API_KEY || undefined,
    secret: serverSecrets(),
  });
  const failed = results.filter((r) => r.outcome.status !== "ok").length;
  console.log(`[accounts-sync] ${results.length} accounts, ${failed} need attention`);
  await tellRecommenders(db);
  await tellReleases(db, steamReleases);
  await tellYearEnded(db);
  await tellMonthEnded(db);
  await checkSales(db, steamSales);
  await tellBadgesEarnedMeanwhile(db, playersWithNews(results));
}
