import type { StoreKind } from "./types.ts";

const HOSTS: [RegExp, StoreKind][] = [
  [/(^|\.)steampowered\.com$|(^|\.)steamcommunity\.com$/, "steam"],
  [/(^|\.)epicgames\.com$/, "epic"],
  [/(^|\.)gog\.com$/, "gog"],
  [/(^|\.)playstation\.com$/, "playstation"],
  [/(^|\.)xbox\.com$|(^|\.)microsoft\.com$/, "xbox"],
  [/(^|\.)nintendo\.(com|co\.uk|de|fr|es|it|co\.jp)$/, "nintendo"],
  [/(^|\.)itch\.io$/, "itch"],
];

/**
 * Classifies a store URL by its host. Providers describe links differently
 * (IGDB's categories have changed over time), so the host is the stable signal.
 * Returns null for anything that is not a store we list.
 */
export function storeKindForUrl(url: string): StoreKind | null {
  let host: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    host = parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
  return HOSTS.find(([pattern]) => pattern.test(host))?.[1] ?? null;
}
