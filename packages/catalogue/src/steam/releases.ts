import { type SteamItem, SteamStoreClient } from "./client.ts";

/** What Steam says of a game's release, as core/releases.ts asks for it. */
export interface SteamRelease {
  out: boolean;
  on: string | null;
  at: Date | null;
}

const day = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);

/**
 * When a game came or will come out. Steam always sends a day for those to come, even when it's a
 * placeholder its page doesn't show ("2027", "Coming soon"): then only what the page shows
 * counts, the year at most (as 31 December).
 */
export function releaseOf({ release }: SteamItem): SteamRelease | null {
  if (!release) return null;
  const { steam_release_date: there, original_release_date: first } = release;
  if (!release.is_coming_soon) {
    const since = there || first;
    return since ? { out: true, on: day(first || since), at: new Date(since * 1000) } : null;
  }
  const shown = release.coming_soon_display ?? "";
  if (!there || !/^date_(full|month|quarter|year)$/.test(shown))
    return { out: false, on: null, at: null };
  const on = day(there);
  return { out: false, on: shown === "date_full" ? on : `${on.slice(0, 4)}-12-31`, at: null };
}

/** Asks Steam about games' releases by their app ids, 100 at a time. Those it doesn't know are left out. */
export async function steamReleases(
  appIds: number[],
  client = new SteamStoreClient(),
): Promise<Map<number, SteamRelease>> {
  const said = new Map<number, SteamRelease>();
  for (const item of await client.getReleases(appIds)) {
    const release = releaseOf(item);
    if (release) said.set(item.appid, release);
  }
  return said;
}
