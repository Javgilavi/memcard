import { t } from "./i18n";
import { configuredSiteUrl } from "./integrations";

/**
 * The site's public origin for absolute links in sitemaps, share cards and
 * structured data. Falls back to the local dev server.
 */
export function siteOrigin(): string {
  return configuredSiteUrl() ?? `http://localhost:${process.env.PORT ?? 3000}`;
}

/** An absolute address for a path on this site. */
export function absoluteUrl(path: string): string {
  return new URL(path, siteOrigin()).toString();
}

/**
 * Open Graph fields every page shares. A page's own `openGraph` replaces the
 * layout's instead of merging with it, so pages spread this into theirs.
 */
export const openGraphBase = { siteName: t("brand.name"), type: "website" } as const;
