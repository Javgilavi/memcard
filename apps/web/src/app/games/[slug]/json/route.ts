import { AGENT_VIEW_CACHE, agentViewHeaders, loadAgentGame } from "@/lib/agent-views";
import { absoluteUrl } from "@/lib/site";

/** A game as JSON, served at /games/<slug>.json (next.config.ts). */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const game = await loadAgentGame(slug);
  if (!game) {
    return Response.json(
      { error: "not_found", message: "memcard has no game at this address." },
      { status: 404, headers: { "Cache-Control": AGENT_VIEW_CACHE } },
    );
  }
  const url = absoluteUrl(`/games/${game.slug}`);
  return Response.json(
    { ...game, url, markdown: `${url}.md` },
    { headers: agentViewHeaders("application/json; charset=utf-8", url) },
  );
}
