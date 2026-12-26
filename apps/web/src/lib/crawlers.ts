/**
 * Which programs may read memcard: the ones that bring players. Nearly all the traffic is programs,
 * and every page they read takes some of the few hours of processor time that the free plan has
 * (docs/deploy.md).
 *
 * - **Search engines, AI assistants and link previews** may read every public page. Assistants are
 *   those that cite and link back (ChatGPT search, Claude, Perplexity), and agents that fetch one
 *   page because a person asked about a game. Previews (WhatsApp, Discord…) alone need the share
 *   pictures, the most expensive thing the site draws.
 * - **Any other program that says it's one** ("bot", "crawler" or "spider" in its name) stays out of
 *   the catalogue (games, releases, series, studios, search, the API behind them) and of the
 *   pictures. The CDN has no copy of most of that, so each page is made for them alone, and every
 *   few weeks a new company reads it one page at a time, day and night: Meta's search crawler
 *   (`meta-webindexer`) did, and SE Ranking's. They may read the rest.
 * - **Training and SEO crawlers** copy thousands of pages to train AI models or sell SEO data.
 *   They're refused everywhere.
 * - **Programs that pose as a browser** to copy the site, from thousands of addresses and under
 *   changing names. They say each page was reached by clicking a link of ours, but ask for it in
 *   a way our pages never make a browser ask: Next fetches the next page from inside this one,
 *   and full loads (new tab, reload, a form) go through public/sw.js, which adds a header. So
 *   when a click has neither, and nobody is signed in, the answer is a small fixed page
 *   (app/browser-check, chosen in next.config.ts) that a browser passes by itself in a moment.
 *
 * robots.txt says all this, and whoever comes anyway gets a 403 before a page is rendered: from
 * Vercel itself (vercel.json), or from deploy/Caddyfile and proxy.ts elsewhere. Those need the names
 * written out, so whatever changes here changes there too (e2e/crawlers.spec.ts compares).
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
  "SERankingBacklinksBot",
];

/** Those whose results people here use. The Wayback Machine keeps what players wrote. */
export const SEARCH_ENGINES = [
  "Googlebot",
  "Google-InspectionTool",
  "bingbot",
  "DuckDuckBot",
  "Applebot",
  "Yandex",
  "Yeti",
  "SeznamBot",
  "Qwantbot",
  "MojeekBot",
  "Kagibot",
  "Bravebot",
  "archive.org_bot",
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

/** The apps that fetch a page and its share picture to show a preview when someone posts a link. */
export const LINK_PREVIEWS = [
  "facebookexternalhit",
  "Facebot",
  "Twitterbot",
  "LinkedInBot",
  "Slackbot",
  "Slackbot-LinkExpanding",
  "Slack-ImgProxy",
  "Discordbot",
  "TelegramBot",
  "WhatsApp",
  "redditbot",
  "Pinterest",
  "Pinterestbot",
  "Mastodon",
  "Synapse",
  "Mattermost-Bot",
  "SkypeUriPreview",
  "Embedly",
  "Iframely",
];

/** What tells a program that says it's one. */
export const SAYS_ITS_A_PROGRAM = "[Bb]ot|BOT|[Cc]rawl|[Ss]pider";

/** Everyone the catalogue is open to of those: also other apps' previews, and Cubot's phones. */
export const WELCOME_IN_THE_CATALOGUE = [
  ...SEARCH_ENGINES,
  ...AI_ASSISTANTS,
  ...LINK_PREVIEWS,
  "Preview",
  "Cubot",
  "CUBOT",
];

const escapeRegExp = (token: string) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const BLOCKED = new RegExp(BLOCKED_CRAWLERS.map(escapeRegExp).join("|"), "i");

/** Whether a request comes from a training or SEO crawler (by its user agent). */
export function isBlockedCrawler(userAgent: string | null | undefined) {
  return Boolean(userAgent && BLOCKED.test(userAgent));
}
