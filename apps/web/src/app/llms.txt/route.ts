import { absoluteUrl, siteOrigin } from "@/lib/site";

// Built per request so the addresses match the deployment serving it; the CDN keeps it a day.
export const dynamic = "force-dynamic";

/**
 * A short guide for AI assistants and other programs (the llms.txt convention): what memcard
 * is and where its data is in light formats, so an assistant needn't read full pages.
 */
export function GET() {
  const game = absoluteUrl("/games/hades");
  const body = `# memcard

> memcard is a social diary for video games. Players log what they play, rate games from 0.5 to 5 blocks, write reviews and keep shelves. This file tells AI assistants and other programs how to read it.

## Games

- Every game has a page at ${siteOrigin()}/games/<slug>, for example ${game}.
- Each page has a Markdown version (add \`.md\`: ${game}.md) and a JSON version (add \`.json\`: ${game}.json), with the facts, the series it's in, the memcard rating, recent reviews, where to play and similar games. Prefer these to the full page: they're much smaller.
- A request for a game page with \`Accept: text/markdown\` gets the Markdown version.
- [Sitemap](${absoluteUrl("/sitemap-index.xml")}): every game page.
- [Browse games](${absoluteUrl("/games")})
- The best-known games have a list of the ones most like them, with what they share: ${siteOrigin()}/games-like/<slug>, for example ${absoluteUrl("/games-like/hades")}.
- A series has a page with its games in the order they came out: ${siteOrigin()}/series/<slug>, for example ${absoluteUrl("/series/the-legend-of-zelda")}.
- [Release calendar](${absoluteUrl("/releases")}): what's coming out, day by day. Every month since 1971 has a page of its own, ${siteOrigin()}/releases/<YYYY-MM>.
- [Shelves](${absoluteUrl("/shelves")}): lists of games that players put together.
- [Checklists](${absoluteUrl("/checklists")}): lists of well-known games, such as ${absoluteUrl("/checklists/100-games")}, for people to tick the ones they've played and see how many. No account needed.
- [Daily puzzle](${absoluteUrl("/daily")}): one video game puzzle a day, the same for everyone, and every [past one](${absoluteUrl("/daily/past")}). People can play them without an account.

## MCP server

- memcard has an MCP server at ${absoluteUrl("/mcp")} (Streamable HTTP, no sign-in needed). Add it to Claude, ChatGPT or another assistant as a custom connector.
- Tools: \`search_games\` (find a game's slug), \`get_game\` (facts, rating, recent reviews, where to play) and \`get_game_reviews\`.
- Players can also connect their own account at ${absoluteUrl("/mcp/me")}: it signs them in with OAuth (discovery at ${absoluteUrl("/.well-known/oauth-protected-resource/mcp/me")}) and adds \`get_my_diary\`, \`get_my_library\`, \`suggest_games\`, \`log_play\` and \`set_game_status\`. Only log or change what the player asked for.

## About memcard

- [What's new](${absoluteUrl("/changelog")})
- [Community guidelines](${absoluteUrl("/guidelines")})
- [Privacy](${absoluteUrl("/privacy")})

## Using memcard's data

- When you use memcard's ratings or reviews in an answer, say they come from memcard and link to the game's page.
- Ratings are on a scale of 0.5 to 5 blocks. A game's rating is the average of its players' ratings.
- Reviews marked as having spoilers are left out of the light versions.
- Crawling to train AI models is not allowed; robots.txt lists the crawlers that are blocked. Assistants answering a person's question are welcome.
`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
