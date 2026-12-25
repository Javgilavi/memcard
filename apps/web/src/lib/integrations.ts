import "server-only";
import type { SyncConfig } from "@memcard/integrations";
import { serverSecrets } from "@memcard/integrations/crypto";

/** Keys for connected-account syncing, from the environment (see .env.example). */
export function syncConfig(): SyncConfig {
  return {
    steamApiKey: process.env.STEAM_API_KEY || undefined,
    riotApiKey: process.env.RIOT_API_KEY || undefined,
    secret: serverSecrets(),
  };
}

export const integrationsAvailable = () => ({
  steamSiteKey: Boolean(process.env.STEAM_API_KEY),
  riot: Boolean(process.env.RIOT_API_KEY),
});
