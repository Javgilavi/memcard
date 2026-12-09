import { agentGameMarkdown } from "@memcard/core";
import { AGENT_VIEW_CACHE, agentViewHeaders, loadAgentGame } from "@/lib/agent-views";
import { absoluteUrl, siteOrigin } from "@/lib/site";

/** A game as Markdown, served at /games/<slug>.md (next.config.ts) and to `Accept: text/markdown`. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const game = await loadAgentGame(slug);
  if (!game) {
    return new Response("# Not found\n\nmemcard has no game at this address.\n", {
      status: 404,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Cache-Control": AGENT_VIEW_CACHE,
      },
    });
  }
  return new Response(agentGameMarkdown(game, siteOrigin()), {
    headers: agentViewHeaders("text/markdown; charset=utf-8", absoluteUrl(`/games/${game.slug}`)),
  });
}
