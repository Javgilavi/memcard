import "server-only";
import { t } from "./i18n";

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

/**
 * The brand line at the top of every email: the memcard card as a PNG (mail
 * apps don't show SVG, and the old "■" character drew as an empty box in some),
 * then the name as text, so it still reads when images are blocked.
 */
export function emailBrandHtml(): string {
  const logo = absoluteUrl("/icons/email-logo.png");
  return `<p style="margin:0 0 24px"><a href="${siteOrigin()}" style="display:inline-block;color:#1b1a17;text-decoration:none;font-weight:700;font-size:22px;letter-spacing:-0.5px;line-height:34px"><img src="${logo}" width="32" height="34" alt="" style="display:inline-block;width:32px;height:34px;border:0;vertical-align:top;margin-right:10px">memcard</a></p>`;
}
