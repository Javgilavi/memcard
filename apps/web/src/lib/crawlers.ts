/**
 * Which automated visitors memcard welcomes. Three kinds of bots read the site:
 *
 * - **Training and SEO crawlers** copy thousands of pages to train AI models or sell SEO data,
 *   and send no players. robots.txt asks them to stay out, and proxy.ts answers 403 to any
 *   that come anyway, before a page is rendered.
 * - **AI assistants**: search indexers that cite and link back (ChatGPT search, Claude,
 *   Perplexity), and agents that fetch one page because a person asked about a game. Welcome,
 *   with the same rules as search engines.
 * - **Link previews** (WhatsApp, Discord…): see app/robots.ts.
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
  "AhrefsBot",
  "SemrushBot",
  "MJ12bot",
  "DotBot",
  "PetalBot",
  "DataForSeoBot",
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
