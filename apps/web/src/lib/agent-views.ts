import "server-only";
import { describeGameForAgents } from "@memcard/core";
import { getDb } from "@memcard/db";
import { alikeFinder } from "./catalogue-cache";
import { socialAvailable } from "./social-availability";

/**
 * The light versions of game pages for AI assistants and other programs
 * (`/games/<slug>.md` and `.json`, next.config.ts). They hold nothing personal, so the CDN
 * keeps one copy for everyone: fresh for an hour, then served once more while it's rebuilt.
 * Building one is a few database reads and no page render.
 */
export const AGENT_VIEW_CACHE = "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400";

export function loadAgentGame(slug: string, options: { reviews?: number; viewerId?: string } = {}) {
  return describeGameForAgents(getDb(), slug, {
    ...options,
    findAlike: alikeFinder(),
    safety: socialAvailable(),
  });
}

/** Headers for a game's light version: cached, pointing at the real page, not indexed. */
export function agentViewHeaders(contentType: string, canonical: string) {
  return {
    "Content-Type": contentType,
    "Cache-Control": AGENT_VIEW_CACHE,
    Link: `<${canonical}>; rel="canonical"`,
    // Search engines should list the page itself, not its copies.
    "X-Robots-Tag": "noindex",
  };
}
