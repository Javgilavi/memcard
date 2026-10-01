import "server-only";
import type { SyncConfig } from "@memcard/integrations";

/** Keys for connected-account syncing, from the environment (see .env.example). */
export function syncConfig(): SyncConfig {
  return {
    steamApiKey: process.env.STEAM_API_KEY || undefined,
    riotApiKey: process.env.RIOT_API_KEY || undefined,
    secret: process.env.BETTER_AUTH_SECRET ?? "",
  };
}

/** The public base URL of the site, for return addresses sent to Steam. */
export function siteUrl(request: Request): string {
  return (process.env.BETTER_AUTH_URL || new URL(request.url).origin).replace(/\/$/, "");
}

export const integrationsAvailable = () => ({
  steamSiteKey: Boolean(process.env.STEAM_API_KEY),
  riot: Boolean(process.env.RIOT_API_KEY),
});
