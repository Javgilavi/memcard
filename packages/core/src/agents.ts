import type { DbOrTx } from "@memcard/db";
import { utcDay } from "./daily.ts";
import { getGameBySlug } from "./games.ts";
import { onlyYear } from "./release-dates.ts";
import type { SafetyOptions } from "./safety.ts";
import { listGameReviews } from "./saves.ts";
import { listSeriesOf } from "./series.ts";
import { type AlikeOption, listSimilarGames } from "./similar.ts";
import { storeLinksFor } from "./stores.ts";

/**
 * A game as AI assistants and other programs read it: the facts on its page, without the
 * page. Served as Markdown and JSON (`/games/<slug>.md`, `.json`) and, later, by memcard's
 * MCP server. Ratings are on memcard's scale of 0.5 to 5 blocks.
 */
export interface AgentGame {
  slug: string;
  title: string;
  summary: string | null;
  /** YYYY-MM-DD, or YYYY when only the year is known. */
  releasedOn: string | null;
  /** Its date hasn't come yet. */
  upcoming: boolean;
  kind: string;
  developers: string[];
  publishers: string[];
  /** The series it's part of, the closest first. */
  series: string[];
  platforms: string[];
  genres: string[];
  labels: { category: string; name: string }[];
  rating: { average: number | null; count: number; scale: "0.5-5 blocks" };
  saves: number;
  reviews: AgentReview[];
  stores: { label: string; url: string; exact: boolean }[];
  editions: { slug: string; title: string; year: number | null }[];
  similar: { slug: string; title: string; year: number | null }[];
}

export interface AgentReview {
  author: string;
  rating: number | null;
  /** The review text, shortened; null when the writer marked it as having spoilers. */
  text: string | null;
  hasSpoilers: boolean;
  writtenOn: string;
}

const REVIEW_LENGTH = 600;

const year = (date: string | null) => (date ? Number(date.slice(0, 4)) : null);

function shorten(text: string, max: number) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max * 0.6 ? cut.lastIndexOf(" ") : max)}…`;
}

/** Everything an assistant needs to talk about one game, or null if there's no such game. */
export async function describeGameForAgents(
  db: DbOrTx,
  slug: string,
  options: { reviews?: number; viewerId?: string } & SafetyOptions & AlikeOption = {},
): Promise<AgentGame | null> {
  const game = await getGameBySlug(db, slug);
  if (!game) return null;
  const date = game.firstReleasedOn;
  const [reviews, similar, series] = await Promise.all([
    listGameReviews(db, game.id, {
      limit: options.reviews ?? 5,
      viewerId: options.viewerId,
      safety: options.safety,
    }),
    listSimilarGames(db, game.id, { limit: 6, findAlike: options.findAlike }),
    listSeriesOf(db, game.id),
  ]);
  return {
    slug: game.slug,
    title: game.title,
    summary: game.summary || null,
    releasedOn: date && onlyYear(date) ? date.slice(0, 4) : date,
    upcoming: date !== null && date > utcDay(),
    kind: game.kind,
    developers: game.developers.map((d) => d.name),
    publishers: game.publishers.map((p) => p.name),
    series: series.map((s) => s.name),
    platforms: game.platforms.map((p) => p.name),
    genres: game.genres.map((g) => g.name),
    labels: game.tags.map((t) => ({ category: t.category, name: t.name })),
    rating: {
      average: game.stats?.ratingAvg ? Math.round((game.stats.ratingAvg / 2) * 10) / 10 : null,
      count: game.stats?.ratingCount ?? 0,
      scale: "0.5-5 blocks",
    },
    saves: game.stats?.saveCount ?? 0,
    reviews: reviews.map((r) => ({
      author: r.author.handle,
      rating: r.rating === null ? null : r.rating / 2,
      text: r.hasSpoilers ? null : shorten(r.body, REVIEW_LENGTH),
      hasSpoilers: r.hasSpoilers,
      writtenOn: r.createdAt.toISOString().slice(0, 10),
    })),
    stores: storeLinksFor(game).map((s) => ({ label: s.label, url: s.url, exact: s.exact })),
    editions: game.related.map((g) => ({
      slug: g.slug,
      title: g.title,
      year: year(g.firstReleasedOn),
    })),
    similar: similar.map((g) => ({ slug: g.slug, title: g.title, year: year(g.firstReleasedOn) })),
  };
}

/** The game as a short Markdown document. `origin` makes links absolute (https://thememcard.com). */
export function agentGameMarkdown(game: AgentGame, origin: string) {
  const link = (slug: string) => `${origin}/games/${slug}`;
  const released = year(game.releasedOn);
  const lines: string[] = [`# ${game.title}${released ? ` (${released})` : ""}`, ""];
  if (game.summary) lines.push(game.summary, "");

  const facts: [string, string][] = [
    [game.upcoming ? "Comes out" : "Released", game.releasedOn ?? ""],
    ["Developer", game.developers.join(", ")],
    ["Publisher", game.publishers.join(", ")],
    ["Series", game.series.join(", ")],
    ["Platforms", game.platforms.join(", ")],
    ["Genres", game.genres.join(", ")],
    [
      "memcard rating",
      game.rating.average === null
        ? "not rated yet"
        : `${game.rating.average} / 5 from ${game.rating.count} rating${game.rating.count === 1 ? "" : "s"}`,
    ],
    ["Saves", `${game.saves} player${game.saves === 1 ? "" : "s"} logged it`],
  ];
  for (const [label, value] of facts) if (value) lines.push(`- **${label}:** ${value}`);
  if (game.labels.length) lines.push(`- **Labels:** ${game.labels.map((l) => l.name).join(", ")}`);
  lines.push(`- **Page:** ${link(game.slug)}`, "");

  if (game.reviews.length) {
    lines.push("## Recent reviews", "");
    for (const r of game.reviews) {
      const rating = r.rating === null ? "" : `, ${r.rating} / 5`;
      const text = r.text ?? "_Contains spoilers; read it on memcard._";
      lines.push(`- **@${r.author}**${rating} (${r.writtenOn}): ${text}`);
    }
    lines.push("");
  }
  if (game.stores.length) {
    lines.push("## Where to play", "");
    for (const s of game.stores)
      lines.push(`- [${s.label}](${s.url})${s.exact ? "" : " (search)"}`);
    lines.push("");
  }
  for (const [heading, list] of [
    ["Other editions", game.editions],
    ["Similar games", game.similar],
  ] as const) {
    if (!list.length) continue;
    lines.push(`## ${heading}`, "");
    for (const g of list)
      lines.push(`- [${g.title}${g.year ? ` (${g.year})` : ""}](${link(g.slug)})`);
    lines.push("");
  }
  lines.push(
    "---",
    `Source: memcard, a diary for the games people play. Log, rate and review at ${link(game.slug)}`,
    "",
  );
  return lines.join("\n");
}
