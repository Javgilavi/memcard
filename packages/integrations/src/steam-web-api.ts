/** The official Steam Web API (needs a Web API key: ours, or the user's own for a private profile). */

import { IntegrationError } from "./errors.ts";

export interface OwnedGame {
  appid: number;
  name?: string;
  playtime_forever: number;
  /** Minutes in the last two weeks; missing when there were none. */
  playtime_2weeks?: number;
  /** Unix time; Steam only sends it to the account's own key. */
  rtime_last_played?: number;
}

export interface WishedApp {
  appid: number;
  /** Unix time. */
  date_added?: number;
}

export class SteamWebApi {
  constructor(
    private readonly key: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private ask(path: string, params: Record<string, string>) {
    const url = `https://api.steampowered.com/${path}?${new URLSearchParams({ key: this.key, format: "json", ...params })}`;
    return this.fetchFn(url, { signal: AbortSignal.timeout(15_000) });
  }

  private async get<T>(path: string, params: Record<string, string>): Promise<T> {
    const response = await this.ask(path, params);
    if (response.status === 401 || response.status === 403)
      throw new IntegrationError("Steam rejected the API key");
    if (!response.ok) throw new IntegrationError(`Steam Web API error ${response.status}`);
    return (await response.json()) as T;
  }

  async playerSummary(steamId: string) {
    const body = await this.get<{
      response: {
        players: { personaname: string; avatarfull?: string; communityvisibilitystate?: number }[];
      };
    }>("ISteamUser/GetPlayerSummaries/v2/", { steamids: steamId });
    return body.response.players[0] ?? null;
  }

  /**
   * Owned games with total minutes played. Returns null when Steam hides the
   * library (private game details), which looks the same as an empty reply.
   */
  async ownedGames(steamId: string): Promise<OwnedGame[] | null> {
    const body = await this.get<{ response: { games?: OwnedGame[] } }>(
      "IPlayerService/GetOwnedGames/v1/",
      {
        steamid: steamId,
        include_appinfo: "1",
        include_played_free_games: "1",
      },
    );
    return body.response.games ?? null;
  }

  /**
   * The apps on a player's wishlist. Null when Steam shows none: it's empty or private (with their
   * game details), and the answer is the same.
   */
  async wishlist(steamId: string): Promise<WishedApp[] | null> {
    const body = await this.get<{ response: { items?: WishedApp[] } }>(
      "IWishlistService/GetWishlist/v1/",
      { steamid: steamId },
    );
    return body.response.items?.length ? body.response.items : null;
  }

  /**
   * The SteamIDs of a player's friends. Null when their list of friends is private, which Steam
   * says with the same answer as for a key without access.
   */
  async friendIds(steamId: string): Promise<string[] | null> {
    const response = await this.ask("ISteamUser/GetFriendList/v1/", {
      steamid: steamId,
      relationship: "friend",
    });
    if (response.status === 401) return null;
    if (response.status === 403) throw new IntegrationError("Steam rejected the API key");
    if (!response.ok) throw new IntegrationError(`Steam Web API error ${response.status}`);
    const body = (await response.json()) as { friendslist?: { friends?: { steamid: string }[] } };
    return (body.friendslist?.friends ?? []).map((friend) => friend.steamid);
  }
}
