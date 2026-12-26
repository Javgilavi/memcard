import { type NextRequest, NextResponse } from "next/server";
import { isBlockedCrawler } from "@/lib/crawlers";

/**
 * Turns away what should never reach a page: broken addresses, and crawlers that ignore
 * robots.txt. It runs for nothing else (see the matcher). On Vercel each run counts like a page
 * does, and it used to run before every one of them, so redirects and visitors' copies live in
 * next.config.ts, which Vercel follows without running anything.
 */
export function proxy(request: NextRequest) {
  if (isBrokenAddress(request.url)) return refuse(400, "Bad request");
  if (isBlockedCrawler(request.headers.get("user-agent")))
    return refuse(403, "This site doesn't allow AI-training or SEO crawlers. See /robots.txt.");
  return NextResponse.next();
}

/** Never kept at the CDN, whatever next.config.ts says about this address. */
const refuse = (status: number, reason: string) =>
  new NextResponse(`${reason}\n`, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Vercel-CDN-Cache-Control": "no-store",
    },
  });

/**
 * Addresses no link on the site makes, only scanners do: a zero byte (Postgres refuses it in
 * text) or a broken escape such as `%E0%A4%A`. Both used to end as a server error. Zero bytes
 * after the `?` are dropped where they're read (lib/search-params.ts).
 */
export function isBrokenAddress(address: string) {
  const { pathname } = new URL(address);
  if (pathname.includes("%00")) return true;
  try {
    decodeURIComponent(pathname);
    return false;
  } catch {
    return true;
  }
}

export const config = {
  matcher: [
    // Only an address with a "%" in it can be broken.
    "/((?!_next/static/|covers/).*%.*)",
    // The names in lib/crawlers.ts; Next reads this without running it, so they're written out.
    // robots.txt stays readable, since it's what tells them to stay out.
    {
      source: "/((?!robots\\.txt$|_next/static/|covers/).*)",
      has: [
        {
          type: "header",
          key: "user-agent",
          value:
            ".*(?:GPTBot|ClaudeBot|anthropic-ai|CCBot|Google-Extended|Applebot-Extended|Bytespider|meta-externalagent|Amazonbot|cohere-training-data-crawler|Diffbot|ImagesiftBot|Timpibot|omgili|ElevenlabsCrawler|AI2Bot|PanguBot|AhrefsBot|SemrushBot|MJ12bot|DotBot|PetalBot|DataForSeoBot|BLEXBot|Barkrowler|serpstatbot|SERankingBacklinksBot).*",
        },
      ],
    },
  ],
};
