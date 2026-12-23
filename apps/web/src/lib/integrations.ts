import "server-only";
import { getDb } from "@memcard/db";
import { refreshAccounts, type SyncConfig } from "@memcard/integrations";
import { after } from "next/server";

/** Keys for connected-account syncing, from the environment (see .env.example). */
export function syncConfig(): SyncConfig {
  return {
    steamApiKey: process.env.STEAM_API_KEY || undefined,
    riotApiKey: process.env.RIOT_API_KEY || undefined,
    secret: process.env.BETTER_AUTH_SECRET ?? "",
  };
}

/**
 * The site's public address: BETTER_AUTH_URL, else the production address
 * Vercel provides, so a Vercel deploy works without setting it by hand.
 */
export function configuredSiteUrl(): string | undefined {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const url = process.env.BETTER_AUTH_URL || (vercel ? `https://${vercel}` : undefined);
  return url?.replace(/\/$/, "");
}

/** Vercel preview addresses, which may also sign people in. */
export function previewOrigins(): string[] {
  return [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
    .filter((host): host is string => Boolean(host))
    .map((host) => `https://${host}`);
}

/** The public base URL of the site, for return addresses sent to Steam. */
export function siteUrl(request: Request): string {
  return configuredSiteUrl() ?? new URL(request.url).origin;
}

export const integrationsAvailable = () => ({
  steamSiteKey: Boolean(process.env.STEAM_API_KEY),
  riot: Boolean(process.env.RIOT_API_KEY),
});

/**
 * Reads the visitor's own Steam and League accounts again once the page is sent, if it's been a
 * while: what they just played is there next time they look.
 */
export function refreshAccountsAfter(userId: string) {
  after(async () => {
    try {
      await refreshAccounts(getDb(), userId, syncConfig());
    } catch (error) {
      console.error("[accounts-refresh]", error);
    }
  });
}
