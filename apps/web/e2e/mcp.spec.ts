import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";

// memcard's MCP server (app/mcp, lib/mcp-server.ts), used the way an assistant would.

async function connect(baseURL: string) {
  const client = new Client({ name: "memcard-e2e", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", baseURL)));
  return client;
}

const text = (result: { content?: unknown }) =>
  (result.content as { type: string; text?: string }[]).map((c) => c.text ?? "").join("\n");

test("assistants can find a game and read it", async ({ baseURL }) => {
  const client = await connect(baseURL!);
  try {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "get_game",
      "get_game_reviews",
      "search_games",
    ]);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);

    const search = await client.callTool({ name: "search_games", arguments: { query: "hades" } });
    expect(text(search)).toContain("slug `hades`");
    const found = (search.structuredContent as { games: { slug: string; url: string }[] }).games;
    expect(found[0]).toMatchObject({ slug: "hades" });
    expect(found[0]?.url).toMatch(/\/games\/hades$/);

    const game = await client.callTool({ name: "get_game", arguments: { slug: "hades" } });
    expect(game.isError).toBeFalsy();
    expect(text(game)).toMatch(/^# Hades \(2020\)/);
    expect(game.structuredContent).toMatchObject({
      slug: "hades",
      developers: ["Supergiant Games"],
      rating: { scale: "0.5-5 blocks" },
    });

    const reviews = await client.callTool({
      name: "get_game_reviews",
      arguments: { slug: "hades", limit: 3 },
    });
    expect(text(reviews)).toContain("Reviews of Hades on memcard");
    expect(
      (reviews.structuredContent as { reviews: unknown[] }).reviews.length,
    ).toBeLessThanOrEqual(3);
  } finally {
    await client.close();
  }
});

test("unknown games and bad input are clear errors", async ({ baseURL }) => {
  const client = await connect(baseURL!);
  try {
    const missing = await client.callTool({
      name: "get_game",
      arguments: { slug: "no-such-game" },
    });
    expect(missing.isError).toBe(true);
    expect(text(missing)).toContain("search_games");
    const bad = await client.callTool({ name: "search_games", arguments: { query: "" } });
    expect(bad.isError).toBe(true);
    // Refused before it reaches the database, whose own errors never get out.
    const odd = await client.callTool({ name: "get_game", arguments: { slug: "ha\0des" } });
    expect(odd.isError).toBe(true);
    expect(text(odd)).toContain("Not valid text");
  } finally {
    await client.close();
  }
});

test("other websites can't call it from a browser", async ({ request }) => {
  const res = await request.post("/mcp", {
    headers: {
      origin: "https://evil.example",
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  });
  expect(res.status()).toBe(403);
});

test("llms.txt and robots.txt know about it", async ({ request }) => {
  expect(await (await request.get("/llms.txt")).text()).toMatch(/MCP server at http[^\s]+\/mcp/);
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /mcp");
});
