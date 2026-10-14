/**
 * Sitemaps are written by hand rather than with Next's sitemap.ts, so they're
 * built on request (cached by the CDN for a day) and the build never needs
 * the database; the catalogue's size, and so the number of parts, can change
 * between deploys.
 */
export const SITEMAP_CACHE = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400";

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function xmlResponse(body: string) {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>${body}`, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": SITEMAP_CACHE },
  });
}

export function urlset(entries: { url: string; lastModified?: Date | null }[]) {
  const items = entries
    .map(
      (e) =>
        `<url><loc>${escapeXml(e.url)}</loc>${e.lastModified ? `<lastmod>${e.lastModified.toISOString()}</lastmod>` : ""}</url>`,
    )
    .join("");
  return `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items}</urlset>`;
}

export function sitemapIndex(urls: string[]) {
  const items = urls.map((url) => `<sitemap><loc>${escapeXml(url)}</loc></sitemap>`).join("");
  return `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items}</sitemapindex>`;
}
