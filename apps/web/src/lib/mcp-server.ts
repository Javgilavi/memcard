import "server-only";
import { agentGameMarkdown, searchGames } from "@memcard/core";
import { getDb } from "@memcard/db";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { loadAgentGame } from "./agent-views";
import { absoluteUrl, siteOrigin } from "./site";

/**
 * memcard's MCP server (served at /mcp): lets AI assistants such as Claude or ChatGPT look up
 * games, ratings and reviews when a person asks. Read-only and public for now. Each tool
 * answers from the same core functions as the site's light versions (lib/agent-views.ts),
 * with small text results and no page render.
 */
export function buildMcpServer() {
  const server = new McpServer(
    { name: "memcard", title: "memcard", version: "1.0.0", websiteUrl: siteOrigin() },
    {
      instructions:
        "memcard is a social diary for video games: players log what they play, rate games from 0.5 to 5 blocks and write reviews. Use search_games to find a game's slug, then get_game for its facts, rating and recent reviews. When you use memcard's ratings or reviews, say they come from memcard and link to the game's page.",
    },
  );

  const readOnly = { readOnlyHint: true, openWorldHint: false } as const;

  server.registerTool(
    "search_games",
    {
      title: "Search games",
      description:
        "Find games in memcard's catalogue by title. Returns each match's slug, title, year and page.",
      inputSchema: z.object({
        query: z.string().trim().min(1).max(100).describe("Part of the title, e.g. 'zelda breath'"),
        limit: z.number().int().min(1).max(20).optional().describe("How many results (default 10)"),
      }),
      annotations: readOnly,
    },
    async ({ query, limit }) => {
      const found = await searchGames(getDb(), query, limit ?? 10);
      const games = found.map((g) => ({
        slug: g.slug,
        title: g.title,
        year: g.firstReleasedOn ? Number(g.firstReleasedOn.slice(0, 4)) : null,
        url: absoluteUrl(`/games/${g.slug}`),
      }));
      const text = games.length
        ? games
            .map((g) => `- ${g.title}${g.year ? ` (${g.year})` : ""}: slug \`${g.slug}\`, ${g.url}`)
            .join("\n")
        : `No games match "${query}".`;
      return { content: [{ type: "text", text }], structuredContent: { games } };
    },
  );

  server.registerTool(
    "get_game",
    {
      title: "Get a game",
      description:
        "A game's facts (release, developer, platforms, genres), its memcard rating, recent reviews without spoilers, where to play it and similar games. Takes the slug from search_games.",
      inputSchema: z.object({
        slug: z.string().trim().min(1).max(200).describe("The game's slug, e.g. 'hades'"),
      }),
      annotations: readOnly,
    },
    async ({ slug }) => {
      const game = await loadAgentGame(slug);
      if (!game) return notFound(slug);
      return {
        content: [{ type: "text", text: agentGameMarkdown(game, siteOrigin()) }],
        structuredContent: { ...game, url: absoluteUrl(`/games/${game.slug}`) },
      };
    },
  );

  server.registerTool(
    "get_game_reviews",
    {
      title: "Get a game's reviews",
      description:
        "The most recent written reviews of a game on memcard, newest first, with each player's rating out of 5. Reviews with spoilers are listed without their text.",
      inputSchema: z.object({
        slug: z.string().trim().min(1).max(200).describe("The game's slug, e.g. 'hades'"),
        limit: z.number().int().min(1).max(20).optional().describe("How many reviews (default 10)"),
      }),
      annotations: readOnly,
    },
    async ({ slug, limit }) => {
      const game = await loadAgentGame(slug, { reviews: limit ?? 10 });
      if (!game) return notFound(slug);
      const text = game.reviews.length
        ? game.reviews
            .map((r) => {
              const rating = r.rating === null ? "" : `, ${r.rating} / 5`;
              return `- @${r.author}${rating} (${r.writtenOn}): ${r.text ?? "[contains spoilers]"}`;
            })
            .join("\n")
        : `${game.title} has no written reviews on memcard yet.`;
      return {
        content: [{ type: "text", text: `Reviews of ${game.title} on memcard:\n\n${text}` }],
        structuredContent: { slug: game.slug, title: game.title, reviews: game.reviews },
      };
    },
  );

  return server;
}

function notFound(slug: string) {
  return {
    content: [
      {
        type: "text" as const,
        text: `memcard has no game with the slug "${slug}". Try search_games.`,
      },
    ],
    isError: true,
  };
}
