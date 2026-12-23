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

export class SteamWebApi {
  constructor(
    private readonly key: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private async get<T>(path: string, params: Record<string, string>): Promise<T> {
    const url = `https://api.steampowered.com/${path}?${new URLSearchParams({ key: this.key, format: "json", ...params })}`;
    const response = await this.fetchFn(url, { signal: AbortSignal.timeout(15_000) });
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
}
