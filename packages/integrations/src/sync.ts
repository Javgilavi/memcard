import { SteamProvider, type SteamStoreClient, storeGames } from "@memcard/catalogue";
import {
  applyMatchDays,
  applyPlaytime,
  claimStaleAccounts,
  countStaleAccounts,
  groupMatchesByDay,
  type PlaytimeEntry,
  recordSyncResult,
} from "@memcard/core";
import type { Db } from "@memcard/db";
import { connectedAccounts, gameLinks, games } from "@memcard/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { decryptSecret } from "./crypto.ts";
import { IntegrationError, playerMessage } from "./errors.ts";
import { RiotApi, type RiotRegion } from "./riot-api.ts";
import { SteamWebApi } from "./steam-web-api.ts";

export interface SyncConfig {
  /** The site's Steam Web API key (reads public libraries). */
  steamApiKey?: string;
  /** A Riot developer or production key. */
  riotApiKey?: string;
  /** Server secrets that open users' personal API keys (`serverSecrets()`). */
  secret: string | readonly string[];
  fetch?: typeof fetch;
  storeClient?: SteamStoreClient;
}

export type SyncOutcome =
  | { status: "ok"; games: number; minutes: number }
  | { status: "private" }
  | { status: "error"; error: string };

const steamUrl = (appid: number | string) => `https://store.steampowered.com/app/${appid}/`;

async function account(db: Db, userId: string, provider: "steam" | "riot") {
  const [row] = await db
    .select()
    .from(connectedAccounts)
    .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, provider)));
  return row ?? null;
}

/** Our game id for each Steam app id we know. */
async function gamesBySteamApp(db: Db, appids: number[]) {
  if (appids.length === 0) return new Map<number, string>();
  const rows = await db
    .select({ url: gameLinks.url, gameId: gameLinks.gameId })
    .from(gameLinks)
    .where(and(eq(gameLinks.kind, "steam"), inArray(gameLinks.url, appids.map(steamUrl))));
  return new Map(rows.map((r) => [Number(/\/app\/(\d+)\//.exec(r.url)?.[1]), r.gameId]));
}

/**
 * Reads the user's Steam library (total minutes and last played per game),
 * adds any games we don't have yet to the catalogue, and records new
 * playtime as diary sessions. Uses the user's own key when they gave one
 * (works for private profiles), otherwise the site key (public profiles).
 */
export async function syncSteamAccount(
  db: Db,
  userId: string,
  config: SyncConfig,
): Promise<SyncOutcome> {
  const linked = await account(db, userId, "steam");
  if (!linked) return { status: "error", error: "Steam isn't connected" };
  try {
    const key = linked.encryptedApiKey
      ? decryptSecret(linked.encryptedApiKey, config.secret)
      : config.steamApiKey;
    if (!key)
      throw new IntegrationError("Add your own Steam Web API key below to bring your library in.");
    const owned = await new SteamWebApi(key, config.fetch).ownedGames(linked.externalId);
    if (owned === null) {
      await recordSyncResult(db, userId, "steam", { status: "private" });
      return { status: "private" };
    }
    const readAt = new Date();
    const played = owned.filter((g) => g.playtime_forever > 0);
    let byApp = await gamesBySteamApp(
      db,
      played.map((g) => g.appid),
    );
    const unknown = played.map((g) => g.appid).filter((id) => !byApp.has(id));
    if (unknown.length > 0) {
      const provider = new SteamProvider({ appIds: unknown, client: config.storeClient });
      for await (const page of provider.fetchGames()) await storeGames(db, provider.name, page);
      byApp = await gamesBySteamApp(
        db,
        played.map((g) => g.appid),
      );
    }
    // Games we don't have go in too: their totals tell what's new once we do.
    const entries: PlaytimeEntry[] = played.map((g) => ({
      gameId: byApp.get(g.appid) ?? null,
      externalGameId: String(g.appid),
      minutesTotal: g.playtime_forever,
      recentMinutes: g.playtime_2weeks,
      lastPlayedAt: g.rtime_last_played ? new Date(g.rtime_last_played * 1000) : null,
    }));
    const result = await applyPlaytime(db, userId, "steam", entries, readAt);
    await recordSyncResult(db, userId, "steam", { status: "ok" });
    return { status: "ok", games: result.tracked, minutes: result.sessionMinutes };
  } catch (error) {
    const message = playerMessage(error);
    await recordSyncResult(db, userId, "steam", { status: "error", error: message });
    return { status: "error", error: message };
  }
}

/** The catalogue entry for League of Legends (it isn't sold on Steam). */
async function leagueOfLegends(db: Db) {
  const [row] = await db
    .select({ id: games.id })
    .from(games)
    .where(eq(games.slug, "league-of-legends"));
  return row?.id ?? null;
}

/** Reads recent League of Legends matches and records them as one session per day. */
export async function syncRiotAccount(
  db: Db,
  userId: string,
  config: SyncConfig,
): Promise<SyncOutcome> {
  const linked = await account(db, userId, "riot");
  if (!linked) return { status: "error", error: "Riot isn't connected" };
  try {
    if (!config.riotApiKey)
      throw new IntegrationError(
        "League of Legends can't be reached right now. Please try again later.",
      );
    const gameId = await leagueOfLegends(db);
    if (!gameId) throw new IntegrationError("League of Legends isn't in our catalogue yet.");
    // A day's session is replaced each time, so only whole days are written: read from two days
    // before the last reading and leave out the first day, which starts halfway.
    const last = linked.playtimeSyncedAt ?? null;
    const readAt = new Date();
    const since = new Date(
      last ? last.getTime() - 2 * 86_400_000 : readAt.getTime() - 14 * 86_400_000,
    );
    const matches = await new RiotApi(config.riotApiKey, { fetch: config.fetch }).recentMatches(
      (linked.region ?? "europe") as RiotRegion,
      linked.externalId,
      { since, count: 60 },
    );
    const [partial] = groupMatchesByDay(
      [{ startedAt: since, durationSeconds: 0, win: false, champion: "" }],
      linked.timeZone,
    );
    const days = groupMatchesByDay(matches, linked.timeZone).filter(
      (d) => !last || d.day !== partial?.day,
    );
    await applyMatchDays(db, userId, gameId, days);
    await db
      .update(connectedAccounts)
      .set({ playtimeSyncedAt: readAt })
      .where(eq(connectedAccounts.id, linked.id));
    await recordSyncResult(db, userId, "riot", { status: "ok" });
    return {
      status: "ok",
      games: matches.length > 0 ? 1 : 0,
      minutes: Math.round(days.reduce((n, d) => n + d.minutes, 0)),
    };
  } catch (error) {
    const message = playerMessage(error);
    await recordSyncResult(db, userId, "riot", { status: "error", error: message });
    return { status: "error", error: message };
  }
}

/** Syncs one account of either kind. */
export function syncAccount(
  db: Db,
  account: { userId: string; provider: "steam" | "riot" },
  config: SyncConfig,
): Promise<SyncOutcome> {
  return account.provider === "steam"
    ? syncSteamAccount(db, account.userId, config)
    : syncRiotAccount(db, account.userId, config);
}

/**
 * Syncs every account that's due (the worker, and the scheduled call to /api/cron/accounts). The
 * least recently synced go first, so with a `deadline` (a timestamp after which no new account
 * starts) a run that can't finish leaves the freshest ones for next time.
 */
export async function syncDueAccounts(
  db: Db,
  config: SyncConfig,
  options: { deadline?: number; now?: () => number } = {},
) {
  const now = options.now ?? Date.now;
  const results = [];
  while (options.deadline === undefined || now() < options.deadline) {
    const [next] = await claimStaleAccounts(db, { limit: 1 });
    if (!next) break;
    results.push({ ...next, outcome: await syncAccount(db, next, config) });
  }
  return { results, skipped: await countStaleAccounts(db) };
}

/** Brings a player's accounts up to date when they visit, if it's been a while. */
export async function refreshAccounts(db: Db, userId: string, config: SyncConfig) {
  const due = await claimStaleAccounts(db, { userId });
  return Promise.all(due.map((account) => syncAccount(db, account, config)));
}
