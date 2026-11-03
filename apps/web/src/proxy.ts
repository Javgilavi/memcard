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
  if (!SITE_PASSWORD_ENABLED || !password) return NextResponse.next();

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
