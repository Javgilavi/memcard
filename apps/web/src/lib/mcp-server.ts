import "server-only";
import {
  agentGameMarkdown,
  blocksToRating,
  getGameBySlug,
  isCoreError,
  listByStatus,
  listDiary,
  listWhoCanBeNamed,
  logSave,
  MAX_PLAYED_WITH,
  searchGames,
  setStatus,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { loadAgentGame } from "./agent-views";
import { earnBadgesAfter } from "./badges";
import { tellDiscordAfter } from "./discord";
import { namesOf } from "./names";
import { pushNewsAfter } from "./push";
import { absoluteUrl, siteOrigin } from "./site";
import { socialAvailable } from "./social-availability";
import { becauseOf, pickedFor } from "./suggestions";
import { clearCopies } from "./visitor-copies";

/** The player an assistant acts for on /mcp/me, and what they allowed it to do. */
export interface AssistantViewer {
  userId: string;
  scopes: string[];
}

/** Text without the zero byte, which Postgres refuses. */
const words = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !value.includes("\0"), "Not valid text");

/**
 * memcard's MCP server: lets AI assistants such as Claude or ChatGPT look up games, ratings
 * and reviews when a person asks (/mcp, public), and, for a player who connected their
 * assistant (/mcp/me), read their diary and library and log plays. Each tool answers from
 * the same core functions as the site, with small text results and no page render.
 */
export function buildMcpServer(viewer?: AssistantViewer) {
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
        query: words(300).describe(
          "Part of the title, e.g. 'zelda breath', or the link of a game's page on Steam",
        ),
        limit: z.number().int().min(1).max(20).optional().describe("How many results (default 10)"),
      }),
      annotations: readOnly,
    },
    answering(async ({ query, limit }) => {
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
    }),
  );

  server.registerTool(
    "get_game",
    {
      title: "Get a game",
      description:
        "A game's facts (release, developer, platforms, genres), its memcard rating, recent reviews without spoilers, where to play it and similar games. Takes the slug from search_games.",
      inputSchema: z.object({
        slug: words(200).describe("The game's slug, e.g. 'hades'"),
      }),
      annotations: readOnly,
    },
    answering(async ({ slug }) => {
      const game = await loadAgentGame(slug, { viewerId: viewer?.userId });
      if (!game) return notFound(slug);
      return {
        content: [{ type: "text", text: agentGameMarkdown(game, siteOrigin()) }],
        structuredContent: { ...game, url: absoluteUrl(`/games/${game.slug}`) },
      };
    }),
  );

  server.registerTool(
    "get_game_reviews",
    {
      title: "Get a game's reviews",
      description:
        "The most recent written reviews of a game on memcard, newest first, with each player's rating out of 5. Reviews with spoilers are listed without their text.",
      inputSchema: z.object({
        slug: words(200).describe("The game's slug, e.g. 'hades'"),
        limit: z.number().int().min(1).max(20).optional().describe("How many reviews (default 10)"),
      }),
      annotations: readOnly,
    },
    answering(async ({ slug, limit }) => {
      const game = await loadAgentGame(slug, {
        reviews: limit ?? 10,
        viewerId: viewer?.userId,
      });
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
    }),
  );

  if (viewer) registerPersonalTools(server, viewer);
  return server;
}

const LIBRARY_STATUSES = [
  "playing",
  "queued",
  "wishlist",
  "paused",
  "dropped",
  "finished",
] as const;
const PLAY_STATUSES = ["finished", "playing", "paused", "dropped"] as const;

/** Tools for the signed-in player (/mcp/me). Writing needs the `diary:write` scope. */
function registerPersonalTools(server: McpServer, viewer: AssistantViewer) {
  const { userId } = viewer;
  const canWrite = viewer.scopes.includes("diary:write");
  const readOnly = { readOnlyHint: true, openWorldHint: false } as const;
  const writes = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

  server.registerTool(
    "get_my_diary",
    {
      title: "My diary",
      description:
        "The signed-in player's diary on memcard: the games they logged, newest first, with dates (null when it isn't known), ratings out of 5 and whether they wrote a review.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).optional().describe("How many entries (default 20)"),
      }),
      annotations: readOnly,
    },
    answering(async ({ limit }) => {
      const entries = await listDiary(getDb(), userId, {
        limit: limit ?? 20,
        safety: socialAvailable(),
      });
      const diary = entries.map((e) => ({
        game: { slug: e.game.slug, title: e.game.title },
        date: e.day,
        rating: e.rating === null ? null : e.rating / 2,
        replay: e.isReplay,
        reviewed: Boolean(e.review),
        url: absoluteUrl(`/saves/${e.id}`),
      }));
      const text = diary.length
        ? diary
            .map(
              (d) =>
                `- ${d.date ?? "No date"}: ${d.game.title}${d.rating === null ? "" : `, ${d.rating} / 5`}${d.replay ? " (replay)" : ""}${d.reviewed ? ", reviewed" : ""}`,
            )
            .join("\n")
        : "The diary is empty so far.";
      return { content: [{ type: "text", text }], structuredContent: { diary } };
    }),
  );

  server.registerTool(
    "get_my_library",
    {
      title: "My library",
      description:
        "Games in the signed-in player's library with one status: playing, queued (want to play next), wishlist, paused, dropped or finished.",
      inputSchema: z.object({
        status: z.enum(LIBRARY_STATUSES).describe("Which shelf of the library"),
        limit: z.number().int().min(1).max(100).optional().describe("How many games (default 50)"),
      }),
      annotations: readOnly,
    },
    answering(async ({ status, limit }) => {
      const found = await listByStatus(getDb(), userId, status, { limit: limit ?? 50 });
      const games = found.map((g) => ({
        slug: g.slug,
        title: g.title,
        url: absoluteUrl(`/games/${g.slug}`),
      }));
      const text = games.length
        ? games.map((g) => `- ${g.title} (slug \`${g.slug}\`)`).join("\n")
        : `No games marked ${status}.`;
      return { content: [{ type: "text", text }], structuredContent: { status, games } };
    }),
  );

  server.registerTool(
    "suggest_games",
    {
      title: "Suggest games",
      description:
        "Games the signed-in player might love and doesn't have yet, best match first. memcard picks them by the games they rated highest, pinned or played most, and says which of those each one is like. The list changes a little every day.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(30).optional().describe("How many games (default 10)"),
      }),
      annotations: readOnly,
    },
    answering(async ({ limit }) => {
      const picked = await pickedFor(userId, limit ?? 10);
      const games = picked.map(({ game, because }) => ({
        slug: game.slug,
        title: game.title,
        year: game.firstReleasedOn ? Number(game.firstReleasedOn.slice(0, 4)) : null,
        because: becauseOf(because),
        url: absoluteUrl(`/games/${game.slug}`),
      }));
      const text = games.length
        ? games
            .map(
              (g) =>
                `- ${g.title}${g.year ? ` (${g.year})` : ""}, slug \`${g.slug}\`: ${g.because}`,
            )
            .join("\n")
        : "Nothing to go by yet: they haven't rated, finished or queued a game that has others like it.";
      return { content: [{ type: "text", text }], structuredContent: { games } };
    }),
  );

  server.registerTool(
    "log_play",
    {
      title: "Log a play",
      description:
        "Adds a game to the signed-in player's diary, as they would on memcard: how it went, an optional rating out of 5 (in halves) and an optional review. Only log what the player asked for. It's public there and, if they connected a Discord channel, posted in it.",
      inputSchema: z.object({
        slug: words(200).describe("The game's slug, from search_games"),
        status: z.enum(PLAY_STATUSES).optional().describe("How it went (default finished)"),
        rating: z
          .number()
          .min(0.5)
          .max(5)
          .multipleOf(0.5)
          .optional()
          .describe("Rating from 0.5 to 5, in halves"),
        review: words(20_000).optional().describe("The player's review, in their words"),
        has_spoilers: z.boolean().optional().describe("Whether the review gives away the story"),
        finished_on: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe("When they finished, YYYY-MM-DD"),
        played_with: z
          .array(words(50))
          .max(MAX_PLAYED_WITH)
          .optional()
          .describe(
            "Handles of the people they played it with. Only people who follow the player can be named, and they're told",
          ),
      }),
      annotations: writes,
    },
    answering(async ({ slug, status, rating, review, has_spoilers, finished_on, played_with }) => {
      if (!canWrite) return readOnlyConnection();
      const game = await getGameBySlug(getDb(), slug);
      if (!game) return notFound(slug);
      const handles = (played_with ?? []).map((handle) => handle.replace(/^@/, "").toLowerCase());
      const canBeNamed =
        handles.length > 0 && socialAvailable()
          ? await listWhoCanBeNamed(getDb(), userId, game.id, 1000)
          : [];
      const named = canBeNamed.filter(({ handle }) => handles.includes(handle));
      const save = await logSave(getDb(), userId, {
        gameId: game.id,
        status: status ?? "finished",
        rating: rating === undefined ? null : blocksToRating(rating),
        finishedOn: finished_on ?? null,
        review: review ? { body: review, hasSpoilers: has_spoilers ?? false } : null,
        playedWith: named.map(({ id }) => id),
      });
      clearCopies({ gameId: game.id });
      tellDiscordAfter(userId, save.news);
      earnBadgesAfter(userId);
      if (named.length > 0) pushNewsAfter();
      const url = absoluteUrl(`/saves/${save.id}`);
      const rated = rating === undefined ? "" : `, rated ${rating} / 5`;
      const withWhom = named.length > 0 ? `, played with ${namesOf(named)}` : "";
      const strangers = handles.filter((handle) => !named.some((one) => one.handle === handle));
      const notNamed =
        strangers.length > 0
          ? ` Not named, since only people who follow the player can be: ${strangers.join(", ")}.`
          : "";
      return {
        content: [
          {
            type: "text",
            text: `Logged ${game.title} as ${status ?? "finished"}${rated}${withWhom}. ${url}${notNamed}`,
          },
        ],
        structuredContent: { saveId: save.id, url },
      };
    }),
  );

  server.registerTool(
    "set_game_status",
    {
      title: "Set a game's status",
      description:
        "Puts a game on one of the signed-in player's library shelves (playing, queued, wishlist, paused, dropped, finished), or takes it off with 'none'.",
      inputSchema: z.object({
        slug: words(200).describe("The game's slug, from search_games"),
        status: z.enum([...LIBRARY_STATUSES, "none"]).describe("The shelf, or 'none' to remove it"),
      }),
      annotations: { ...writes, idempotentHint: true },
    },
    answering(async ({ slug, status }) => {
      if (!canWrite) return readOnlyConnection();
      const game = await getGameBySlug(getDb(), slug);
      if (!game) return notFound(slug);
      await setStatus(getDb(), userId, game.id, status === "none" ? null : status);
      if (status === "finished") earnBadgesAfter(userId);
      const text =
        status === "none"
          ? `Removed ${game.title} from the library.`
          : `${game.title} is now marked ${status}.`;
      return {
        content: [{ type: "text", text }],
        structuredContent: { slug: game.slug, status },
      };
    }),
  );
}

/**
 * A tool whose errors the assistant can relay: memcard's own (limits, validation) as they are,
 * anything else logged here and kept to a plain sentence there.
 */
function answering<Args extends unknown[], Result>(run: (...args: Args) => Promise<Result>) {
  return async (...args: Args) => {
    try {
      return await run(...args);
    } catch (error) {
      if (!isCoreError(error)) console.error("[mcp]", error);
      const message = isCoreError(error)
        ? error.message
        : "Something went wrong on memcard's side. Try again in a minute.";
      return { content: [{ type: "text" as const, text: message }], isError: true };
    }
  };
}

function readOnlyConnection() {
  return {
    content: [
      {
        type: "text" as const,
        text: "This connection can only read. Reconnect memcard and allow logging plays to do this.",
      },
    ],
    isError: true,
  };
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
