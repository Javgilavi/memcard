import { timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Turned off for now, so the site opens without the password prompt even
 * while SITE_PASSWORD is set in Vercel. Set back to true to ask for it again.
 */
const SITE_PASSWORD_ENABLED = false;

/**
 * Optional site-wide password for test deployments (SITE_PASSWORD). The
 * browser asks once and remembers it; any user name works. Unset, the site
 * is open. This only hides the site: every action still checks its user.
 */
export function proxy(request: NextRequest) {
  const canonical = canonicalRedirect(request);
  if (canonical) return canonical;

  const password = process.env.SITE_PASSWORD;
  if (!SITE_PASSWORD_ENABLED || !password) return anonymousGamePage(request) ?? NextResponse.next();

  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    const given = decoded.slice(decoded.indexOf(":") + 1);
    if (sameSecret(given, password)) return NextResponse.next();
  }
  return new NextResponse("Password required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="memcard", charset="UTF-8"' },
  });
}

/**
 * In production the site answers on its own address only (BETTER_AUTH_URL,
 * e.g. thememcard.com): the project's *.vercel.app names redirect there for
 * good, keeping the path, so old links work and sign-in cookies, share cards
 * and emails all use one origin. Previews keep their own addresses.
 */
function canonicalRedirect(request: NextRequest) {
  const site = process.env.BETTER_AUTH_URL;
  if (process.env.VERCEL_ENV !== "production" || !site) return null;
  const target = new URL(site);
  const host = request.headers.get("host") ?? "";
  if (host === target.host || !host.endsWith(".vercel.app")) return null;
  const { pathname, search } = request.nextUrl;
  return NextResponse.redirect(new URL(`${pathname}${search}`, target), 308);
}

/** Better Auth's session cookies, plain or with the `__Secure-` prefix it uses over HTTPS. */
const SESSION_COOKIE = /^(__Secure-)?better-auth\.session_(token|data)$/;
const GAME_PAGE = /^\/games\/[^/]+\/?$/;

/**
 * How long Vercel's CDN keeps the signed-out copy of a game page: an hour fresh, then served
 * once more while it's rebuilt in the background, for up to a day.
 */
export const ANONYMOUS_CDN_CACHE = "max-age=3600, stale-while-revalidate=86400";

/**
 * Signed-out visits to a game page, crawlers above all, share one copy kept at Vercel's CDN
 * instead of each rendering the page again (the free plan's CPU allowance is small, and
 * search engines walk the whole catalogue). Anyone carrying a session cookie gets the live,
 * personal page as before. The copy is reached through a rewrite to `?_anon=1`, so it has its
 * own cache entry: the CDN keys on the rewritten address, and a signed-in request for the same
 * page, which isn't rewritten, can never be answered with it. `Vercel-CDN-Cache-Control` only
 * talks to Vercel's CDN; browsers still get Next's own no-store header.
 */
export function anonymousGamePage(request: NextRequest) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (!GAME_PAGE.test(request.nextUrl.pathname)) return null;
  if (request.cookies.getAll().some((cookie) => SESSION_COOKIE.test(cookie.name))) return null;
  const url = request.nextUrl.clone();
  url.searchParams.set("_anon", "1");
  return NextResponse.rewrite(url, {
    headers: { "Vercel-CDN-Cache-Control": ANONYMOUS_CDN_CACHE },
  });
}

/** Compares in constant time once the lengths match (only the length can leak). */
function sameSecret(given: string, expected: string) {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const config = {
  // Build assets, resized images and the bundled cover art stay public, so
  // image optimisation (which fetches covers without the password) keeps working.
  // So do the app manifest, icons, service worker and offline page: browsers
  // fetch those without the password too. Vercel Cron (its own bearer secret) and mail apps'
  // one-click unsubscribe can't send it either.
  matcher: [
    "/((?!_next/static|_next/image|covers/|favicon.ico|icon|apple-icon|manifest\\.webmanifest$|sw\\.js$|offline$|api/cron/|api/digest/).*)",
  ],
};
