import "server-only";
import type { AskSales } from "@memcard/core";
import { socialAvailable } from "./social-availability";

/** Needs its own tables (migration 0035), which previews don't have. */
export const salesAvailable = socialAvailable;

/** Loaded only when there's something to ask. Once and briefly: in an hour there's another go. */
export const askSales: AskSales = async (appIds, country) => {
  const { SteamStoreClient, steamSales } = await import("@memcard/catalogue");
  return steamSales(appIds, country, new SteamStoreClient({ attempts: 1, timeoutMs: 8_000 }));
};
