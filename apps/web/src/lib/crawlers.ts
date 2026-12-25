/**
 * Which automated visitors memcard welcomes. These kinds of bots read the site:
 *
 * - **Training and SEO crawlers** copy thousands of pages to train AI models or sell SEO data,
 *   and send no players. robots.txt asks them to stay out, and any that come anyway get a 403
 *   before a page is rendered: from Vercel itself (vercel.json), or from proxy.ts elsewhere.
 *   Both need the names written out, so add new ones there too (e2e/crawlers.spec.ts compares).
 * - **AI assistants**: search indexers that cite and link back (ChatGPT search, Claude,
 *   Perplexity), and agents that fetch one page because a person asked about a game. Welcome,
 *   with the same rules as search engines.
 * - **Link previews** (WhatsApp, Discord…): see app/robots.ts. They alone need the share
 *   pictures, the most expensive thing the site draws.
 * - **Meta's search crawler** (`meta-webindexer`) goes through the catalogue one page at a time,
 *   day and night: every game and, once kept out of those, every mix of filters in the lists of
 *   them. It asks for the share pictures too. The CDN has no copy of nearly any of that, so each
 *   one is made for it alone, and it sends next to no players: vercel.json keeps it out of the
 *   catalogue (games, releases, series, studios, lists, search and the API behind them) and the
 *   pictures. It may read the rest.
 * - **Programs that pose as a browser** to copy the site, from thousands of addresses and under
 *   changing names. They say each page was reached by clicking a link of ours, but ask for it in
 *   a way our pages never make a browser ask: Next fetches the next page from inside this one,
 *   and full loads (new tab, reload, a form) go through public/sw.js, which adds a header. So
 *   when a click has neither, and nobody is signed in, the answer is a small fixed page
 *   (app/browser-check, chosen in next.config.ts) that a browser passes by itself in a moment.
 *
 * Names are the user-agent tokens each company documents. Google-Extended and
 * Applebot-Extended are robots.txt tokens only (they never appear in a user agent).
 */
export const BLOCKED_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "anthropic-ai",
  "CCBot",
  "Google-Extended",
  "Applebot-Extended",
  "Bytespider",
  "meta-externalagent",
  "Amazonbot",
  "cohere-training-data-crawler",
  "Diffbot",
  "ImagesiftBot",
  "Timpibot",
  "omgili",
  "ElevenlabsCrawler",
  "AI2Bot",
  "PanguBot",
  "AhrefsBot",
  "SemrushBot",
  "MJ12bot",
  "DotBot",
  "PetalBot",
  "DataForSeoBot",
  "BLEXBot",
  "Barkrowler",
  "serpstatbot",
];

export const AI_ASSISTANTS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "DuckAssistBot",
  "MistralAI-User",
];

const escapeRegExp = (token: string) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const BLOCKED = new RegExp(BLOCKED_CRAWLERS.map(escapeRegExp).join("|"), "i");

/** Whether a request comes from a training or SEO crawler (by its user agent). */
export function isBlockedCrawler(userAgent: string | null | undefined) {
  return Boolean(userAgent && BLOCKED.test(userAgent));
}
