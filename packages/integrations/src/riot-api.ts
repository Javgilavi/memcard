/** Riot Games API: account by Riot ID and League of Legends match history (needs RIOT_API_KEY). */

import { IntegrationError } from "./errors.ts";

export const RIOT_REGIONS = ["americas", "europe", "asia", "sea"] as const;
export type RiotRegion = (typeof RIOT_REGIONS)[number];

export interface RiotMatch {
  startedAt: Date;
  durationSeconds: number;
  win: boolean;
  champion: string;
}

export class RiotApi {
  private lastRequestAt = 0;

  constructor(
    private readonly key: string,
    private readonly options: { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void> } = {},
  ) {}

  private async get<T>(region: RiotRegion, path: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      // Development keys allow 20 requests a second; stay well under.
      const wait = this.lastRequestAt + 80 - Date.now();
      if (wait > 0) await this.sleep(wait);
      this.lastRequestAt = Date.now();
      const response = await (this.options.fetch ?? fetch)(
        `https://${region}.api.riotgames.com${path}`,
        {
          headers: { "X-Riot-Token": this.key },
          signal: AbortSignal.timeout(15_000),
        },
      );
      if (response.ok) return (await response.json()) as T;
      if (response.status === 404)
        throw new IntegrationError("Riot account not found — check the name and #tag");
      if (response.status === 401 || response.status === 403)
        // Usually memcard's key expired (Riot's development keys last a day): nothing the player
        // can fix, so say so plainly.
        throw new IntegrationError(
          "League of Legends can't be reached right now. Please try again later.",
        );
      if (response.status === 429 && attempt < 3) {
        await this.sleep(Number(response.headers.get("retry-after") ?? 2) * 1000);
        continue;
      }
      throw new IntegrationError(`Riot API error ${response.status}`);
    }
  }

  private sleep(ms: number) {
    return (this.options.sleep ?? ((t) => new Promise((r) => setTimeout(r, t))))(ms);
  }

  async accountByRiotId(region: RiotRegion, gameName: string, tagLine: string) {
    return this.get<{ puuid: string; gameName: string; tagLine: string }>(
      region,
      `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`,
    );
  }

  /** The player's matches since a date (most recent first), with duration, result and champion. */
  async recentMatches(
    region: RiotRegion,
    puuid: string,
    options: { since?: Date; count?: number } = {},
  ) {
    const params = new URLSearchParams({ count: String(options.count ?? 40) });
    if (options.since) params.set("startTime", String(Math.floor(options.since.getTime() / 1000)));
    const ids = await this.get<string[]>(
      region,
      `/lol/match/v5/matches/by-puuid/${puuid}/ids?${params}`,
    );
    const matches: RiotMatch[] = [];
    for (const id of ids) {
      const match = await this.get<{
        info: {
          gameStartTimestamp?: number;
          gameCreation: number;
          gameDuration: number;
          participants: { puuid: string; win: boolean; championName: string }[];
        };
      }>(region, `/lol/match/v5/matches/${id}`);
      const me = match.info.participants.find((p) => p.puuid === puuid);
      if (!me) continue;
      matches.push({
        startedAt: new Date(match.info.gameStartTimestamp ?? match.info.gameCreation),
        durationSeconds: match.info.gameDuration,
        win: me.win,
        champion: me.championName,
      });
    }
    return matches;
  }
}

/** "Name#TAG" → parts, or null. */
export function parseRiotId(input: string): { gameName: string; tagLine: string } | null {
  const m = /^\s*([^#]{3,16})#([A-Za-z0-9]{2,5})\s*$/.exec(input);
  return m ? { gameName: (m[1] as string).trim(), tagLine: m[2] as string } : null;
}
