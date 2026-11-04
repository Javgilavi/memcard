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

/**
 * The brand line at the top of every email: the memcard card as a PNG (mail
 * apps don't show SVG, and the old "■" character drew as an empty box in some),
 * then the name as text, so it still reads when images are blocked. The image
 * lives under /icons, which stays public even behind the site password.
 */
export function emailBrandHtml(): string {
  const logo = absoluteUrl("/icons/email-logo.png");
  return `<p style="margin:0 0 24px"><a href="${siteOrigin()}" style="display:inline-block;color:#1b1a17;text-decoration:none;font-weight:700;font-size:22px;letter-spacing:-0.5px;line-height:34px"><img src="${logo}" width="32" height="34" alt="" style="display:inline-block;width:32px;height:34px;border:0;vertical-align:top;margin-right:10px">memcard</a></p>`;
}
