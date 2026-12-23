import { timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { isBlockedCrawler } from "@/lib/crawlers";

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
  if (isBrokenAddress(request.url)) {
    return new NextResponse("Bad request\n", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const canonical = canonicalRedirect(request);
  if (canonical) return canonical;

  // Training and SEO crawlers that ignore robots.txt stop here, before any page renders.
  // robots.txt stays readable, since it's what tells them to stay out.
  if (
    request.nextUrl.pathname !== "/robots.txt" &&
    isBlockedCrawler(request.headers.get("user-agent"))
  ) {
    return new NextResponse(
      "This site doesn't allow AI-training or SEO crawlers. See /robots.txt.\n",
      {
        status: 403,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      },
    );
  }

  const password = process.env.SITE_PASSWORD;
  if (!SITE_PASSWORD_ENABLED || !password) return anonymousGamePage(request) ?? NextResponse.next();

  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    const given = decoded.slice(decoded.indexOf(":") + 1);
    if (sameSecret(given, password)) return anonymousGamePage(request) ?? NextResponse.next();
  }
  return new NextResponse("Password required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="memcard", charset="UTF-8"' },
  });
}

/**
 * Addresses no link on the site makes, only scanners do: a zero byte (Postgres refuses it in
 * text) or a broken escape such as `%E0%A4%A`. Both used to end as a server error.
 */
export function isBrokenAddress(address: string) {
  if (/%00/.test(address)) return true;
  try {
    decodeURIComponent(new URL(address).pathname);
    return false;
  } catch {
    return true;
  }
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
// A game page; `/games/<slug>.md` and `.json` (the light versions) are not.
const GAME_PAGE = /^\/games\/[^/.]+\/?$/;

/**
 * Signed-out visits to a game page, crawlers above all, share one copy kept at Vercel's CDN
 * instead of each rendering the page again (the free plan's CPU allowance is small, and
 * search engines walk the whole catalogue). Anyone carrying a session cookie gets the live,
 * personal page as before.
 *
 * Two halves, and both are needed. The CDN header itself comes from a route rule in
 * next.config.ts (Vercel ignores one set here on a rewrite), which applies only to requests
 * without a session cookie, the same test as below. This rewrite gives the copy its own
 * address, `?_anon=1`: the CDN keys on the rewritten address, so a signed-in request for the
 * same page, which isn't rewritten, can never be answered with the shared copy.
 */
export function anonymousGamePage(request: NextRequest) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (!GAME_PAGE.test(request.nextUrl.pathname)) return null;
  // Programs that ask for Markdown (AI assistants, mostly) get the game's light version, which
  // is the same for everyone and far cheaper than the page.
  const accept = request.headers.get("accept") ?? "";
  if (accept.includes("text/markdown") && !accept.includes("text/html")) {
    const url = request.nextUrl.clone();
    url.pathname = `${url.pathname.replace(/\/$/, "")}/md`;
    return NextResponse.rewrite(url);
  }
  if (request.cookies.getAll().some((cookie) => SESSION_COOKIE.test(cookie.name))) return null;
  const url = request.nextUrl.clone();
  url.searchParams.set("_anon", "1");
  return NextResponse.rewrite(url);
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
