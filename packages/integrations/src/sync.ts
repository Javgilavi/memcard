import { SteamProvider, type SteamStoreClient, storeGames } from "@memcard/catalogue";
import {
  addSteamWishlist,
  applyMatchDays,
  applyPlaytime,
  claimStaleAccounts,
  countStaleAccounts,
  groupMatchesByDay,
  type PlaytimeEntry,
  queueBoughtWishes,
  recordSyncResult,
} from "@memcard/core";
import type { Db } from "@memcard/db";
import { connectedAccounts, gameLinks, games, playtimeSnapshots } from "@memcard/db/schema";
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
  /** `wished`: how many games came from their Steam wishlist, if it's brought here. */
  | { status: "ok"; games: number; minutes: number; wished?: number }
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

/** The player's own Steam key when they gave one (it reads a private profile too), else the site's. */
function steamKey(linked: { encryptedApiKey: string | null }, config: SyncConfig) {
  const key = linked.encryptedApiKey
    ? decryptSecret(linked.encryptedApiKey, config.secret)
    : config.steamApiKey;
  if (!key)
    throw new IntegrationError("Add your own Steam Web API key in Settings to use your account.");
  return key;
}

export type SteamFriendsRead =
  | { status: "ok"; ids: string[] }
  | { status: "private" }
  | { status: "error"; error: string };

/**
 * Who a player's friends on Steam are (their SteamIDs), for finding them here. Only when the
 * player asks, as Steam's terms want it, and nothing of it is stored.
 */
export async function readSteamFriends(
  db: Db,
  userId: string,
  config: SyncConfig,
): Promise<SteamFriendsRead> {
  const linked = await account(db, userId, "steam");
  if (!linked) return { status: "error", error: "Steam isn't connected" };
  try {
    const steam = new SteamWebApi(steamKey(linked, config), config.fetch);
    const ids = await steam.friendIds(linked.externalId);
    return ids ? { status: "ok", ids } : { status: "private" };
  } catch (error) {
    return { status: "error", error: playerMessage(error) };
  }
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

/** Adds apps we don't have to the catalogue: those that are games with a page on Steam's store. */
async function addFromStore(db: Db, appIds: number[], config: SyncConfig) {
  const provider = new SteamProvider({ appIds, client: config.storeClient });
  for await (const page of provider.fetchGames()) await storeGames(db, provider.name, page);
}

const utcDay = (date: Date | null) => date?.toISOString().slice(0, 10);

/**
 * Which of the apps we don't have to ask Steam's store about: new ones at once, those asked about
 * before (tools, games no longer sold) once a day.
 */
async function appsToLookUp(
  db: Db,
  linked: { userId: string; playtimeSyncedAt: Date | null },
  appids: number[],
  now: Date,
) {
  if (appids.length === 0 || utcDay(linked.playtimeSyncedAt) !== utcDay(now)) return appids;
  const known = await db
    .select({ id: playtimeSnapshots.externalGameId })
    .from(playtimeSnapshots)
    .where(
      and(eq(playtimeSnapshots.userId, linked.userId), eq(playtimeSnapshots.provider, "steam")),
    );
  const asked = new Set(known.map((k) => k.id));
  return appids.filter((id) => !asked.has(String(id)));
}

export type WishlistOutcome =
  /** `added`: new on their wishlist here. `missing`: we couldn't find them, or they aren't games. */
  | { status: "ok"; added: number; missing: number }
  /** Empty or private: Steam answers the same. */
  | { status: "hidden" }
  | { status: "error"; error: string };

/** How many apps of a wishlist to look for in Steam's store at once, the last they added first. */
const MAX_WISHES_TO_LOOK_UP = 500;

/** Brings what a player has added to their Steam wishlist since it was last read, or all of it. */
async function readWishlist(
  db: Db,
  linked: { userId: string; externalId: string; wishlistUntil: Date | null },
  steam: SteamWebApi,
  config: SyncConfig,
): Promise<WishlistOutcome> {
  const all = await steam.wishlist(linked.externalId);
  if (!all) return { status: "hidden" };
  // By Steam's clock alone: one that takes a while to show up there isn't missed.
  const since = linked.wishlistUntil ? linked.wishlistUntil.getTime() / 1000 : -1;
  const wished = all
    .map(({ appid, date_added: at = 0 }) => ({ appid, at }))
    .filter(({ at }) => at > since)
    .sort((a, b) => b.at - a.at);
  const [last] = wished;
  if (!last) return { status: "ok", added: 0, missing: 0 };
  const apps = wished.map(({ appid }) => appid);
  let byApp = await gamesBySteamApp(db, apps);
  let until = new Date(last.at * 1000);
  const unknown = apps.filter((id) => !byApp.has(id)).slice(0, MAX_WISHES_TO_LOOK_UP);
  if (unknown.length > 0) {
    try {
      await addFromStore(db, unknown, config);
    } catch (error) {
      // The ones we know come all the same, and tomorrow's reading starts from the same place.
      console.warn("[steam-wishlist] looking up new games failed:", error);
      until = linked.wishlistUntil ?? new Date(0);
    }
    byApp = await gamesBySteamApp(db, apps);
  }
  const gameIds = apps.flatMap((id) => byApp.get(id) ?? []);
  const added = await addSteamWishlist(db, linked.userId, gameIds, {
    readFrom: linked.externalId,
    until,
  });
  return { status: "ok", added, missing: apps.length - gameIds.length };
}

/** Brings a player's Steam wishlist here, now and from now on. Only when they ask for it. */
export async function bringSteamWishlist(
  db: Db,
  userId: string,
  config: SyncConfig,
): Promise<WishlistOutcome> {
  const linked = await account(db, userId, "steam");
  if (!linked) return { status: "error", error: "Steam isn't connected" };
  try {
    const steam = new SteamWebApi(steamKey(linked, config), config.fetch);
    return await readWishlist(db, linked, steam, config);
  } catch (error) {
    return { status: "error", error: playerMessage(error) };
  }
}

/**
 * Reads the user's Steam library (total minutes and last played per game),
 * adds any games we don't have yet to the catalogue, and records new
 * playtime as diary sessions. Uses the user's own key when they gave one
 * (works for private profiles), otherwise the site key (public profiles).
 * Where they asked for their wishlist too, what they bought from it goes to
 * their queue, and what they added there comes: once a day, or right away
 * (`wishlist`).
 */
export async function syncSteamAccount(
  db: Db,
  userId: string,
  config: SyncConfig,
  { wishlist = false }: { wishlist?: boolean } = {},
): Promise<SyncOutcome> {
  const linked = await account(db, userId, "steam");
  if (!linked) return { status: "error", error: "Steam isn't connected" };
  try {
    const steam = new SteamWebApi(steamKey(linked, config), config.fetch);
    const owned = await steam.ownedGames(linked.externalId);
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
    const unknown = await appsToLookUp(
      db,
      linked,
      played.map((g) => g.appid).filter((id) => !byApp.has(id)),
      readAt,
    );
    if (unknown.length > 0) {
      try {
        await addFromStore(db, unknown, config);
      } catch (error) {
        // What was played counts all the same; tomorrow's first sync asks about them again.
        console.warn("[steam-sync] looking up new games failed:", error);
      }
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
    const result = await applyPlaytime(db, userId, "steam", entries, readAt, linked.externalId);
    let wished: number | undefined;
    if (linked.wishlistUntil) {
      const bought = owned.map((g) => steamUrl(g.appid));
      await queueBoughtWishes(db, userId, bought, readAt);
      if (wishlist || utcDay(linked.playtimeSyncedAt) !== utcDay(readAt)) {
        try {
          const brought = await readWishlist(db, linked, steam, config);
          if (brought.status === "ok") wished = brought.added;
        } catch (error) {
          // The library is what matters here; the wishlist is read again tomorrow.
          console.warn("[steam-wishlist] reading it failed:", error);
        }
      }
    }
    await recordSyncResult(db, userId, "steam", { status: "ok" });
    return { status: "ok", games: result.tracked, minutes: result.sessionMinutes, wished };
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

/** Matches read in one sync, each a request to Riot. */
const MAX_MATCHES = 60;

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
      { since, count: MAX_MATCHES },
    );
    const [partial] = groupMatchesByDay(
      [{ startedAt: since, durationSeconds: 0, win: false, champion: "" }],
      linked.timeZone,
    );
    const all = groupMatchesByDay(matches, linked.timeZone);
    const days = all.filter((d) => !last || d.day !== partial?.day);
    await applyMatchDays(db, userId, gameId, days, {
      readFrom: linked.externalId,
      readAt,
      // With more matches than we ask for, the oldest day read is cut short as well.
      partialDay: matches.length >= MAX_MATCHES ? all[0]?.day : partial?.day,
    });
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

/** Whose diary got something new from these syncs. */
export const playersWithNews = (results: { userId: string; outcome: SyncOutcome }[]) =>
  results
    .filter(({ outcome }) => outcome.status === "ok" && outcome.games + outcome.minutes > 0)
    .map(({ userId }) => userId);

/** Brings a player's accounts up to date when they visit, if it's been a while. */
export async function refreshAccounts(db: Db, userId: string, config: SyncConfig) {
  const due = await claimStaleAccounts(db, { userId });
  return Promise.all(
    due.map(async (account) => ({ ...account, outcome: await syncAccount(db, account, config) })),
  );
}
