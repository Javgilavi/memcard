import type { Sale } from "@memcard/core";
import { genreStyle } from "@memcard/core/genres";
import { type CSSProperties, type ReactNode, ViewTransition } from "react";
import { t } from "@/lib/i18n";
import { titleWithin } from "@/lib/title-within";
import { SaleTag } from "../sales/sale-price";
import { CoverImage } from "./cover-image";
import { MorphLink } from "./morph-link";
import { PlayedMark } from "./played";
import { ReleaseDay } from "./release-day";

export interface CardGame {
  slug: string;
  title: string;
  coverUrl: string | null;
  firstReleasedOn?: string | null;
  steamUrl?: string | null;
  /** Main genre slug; decides the frame colour. */
  primaryGenre?: string | null;
  /** Game of the Year winners get the holographic frame. */
  goty?: boolean;
}

/** Frame and text colour for a game: its genre's colour, or foil for award winners. */
export function frameFor(game: Pick<CardGame, "primaryGenre" | "goty">) {
  const style = genreStyle(game.primaryGenre);
  return game.goty
    ? { className: "holo", style: { color: "#1b1a17" } as CSSProperties }
    : {
        className: "",
        style: { background: style.frame, color: style.onFrame } as CSSProperties,
      };
}

/** Shared name for the cover morph between a card and its game page. */
export const coverTransitionName = (slug: string) => `cover-${slug}`;

/**
 * How wide a cover is on phones, as told to the browser, which picks the file from it. It's less than
 * the truth: phones have up to three dots to a pixel, but in a picture nobody tells them from two, and
 * the file for three weighs four times as much. So every card gets the one of 320, a game's own page
 * too: after a tap, the cover is there already.
 */
const PHONE_COVER = "88px";
/** The same for the small ones, which then get the file of 160. */
export const PHONE_THUMB = "53px";

/** How wide each card is, for `sizes`. */
const CARD_SIZES = {
  sm: PHONE_THUMB,
  md: `(min-width: 640px) 144px, ${PHONE_COVER}`,
  pile: `(min-width: 640px) 208px, ${PHONE_COVER}`,
  tile: `(min-width: 640px) 96px, ${PHONE_THUMB}`,
  pick: `(min-width: 1024px) 180px, (min-width: 640px) 22vw, ${PHONE_COVER}`,
  fill: `(min-width: 1024px) 170px, (min-width: 640px) 22vw, ${PHONE_COVER}`,
} as const;

/**
 * How many covers at the top of a page load at once, in a grid and in a row that scrolls sideways: the
 * ones a phone shows. The others load when they're about to be seen, on wide screens right after these.
 */
export const EAGER_IN_GRID = 6;
export const EAGER_IN_ROW = 3;

/**
 * The cover art in a thin black border, cut with the same diagonal corner as
 * the card around it.
 */
function Artwork({
  game,
  native = false,
  small = false,
  titled = !small,
  eager = false,
  sizes = CARD_SIZES.fill,
}: {
  game: CardGame;
  native?: boolean;
  small?: boolean;
  /** Without art, its label says the title; small ones usually have it beside them. */
  titled?: boolean;
  eager?: boolean;
  sizes?: string;
}) {
  return (
    <div className={`bg-[#0d0c0b] ${small ? "notch-art-sm p-px" : "notch-art p-[2px]"}`}>
      <div className={`overflow-hidden bg-[#0d0c0b] ${small ? "notch-art-sm" : "notch-art"}`}>
        {game.coverUrl ? (
          native ? (
            <CoverImage
              src={game.coverUrl}
              alt={game.title}
              sizes={`(min-width: 768px) 208px, ${PHONE_COVER}`}
              priority="high"
              className="block h-auto w-full"
            />
          ) : (
            <div className="relative aspect-[3/4] w-full">
              <CoverImage
                src={game.coverUrl}
                alt={game.title}
                sizes={sizes}
                priority={eager ? "eager" : "lazy"}
                className="absolute inset-0 h-full w-full object-cover"
              />
            </div>
          )
        ) : (
          // No art yet (many console games): a cartridge label of its own instead of a
          // blank, so a row of them reads as designed. Colour, stripes and the pixel motif
          // come from the title, so a game always looks the same.
          <div
            role="img"
            aria-label={game.title}
            className={`cartridge-label @container relative flex aspect-[3/4] w-full flex-col overflow-hidden text-[#f4efe6] ${small ? "p-1" : "p-2.5"}`}
            style={placeholderStyle(game.title)}
          >
            <span aria-hidden="true" className="cartridge-stripes" />
            <PixelMotif title={game.title} className={small ? "w-3" : "w-7"} />
            {titled ? (
              <span
                className={`relative mt-auto line-clamp-4 font-display leading-[1.1] font-bold tracking-tight [text-wrap:balance] ${small ? "text-[clamp(9px,15cqw,13px)]" : "text-[clamp(13px,11cqw,32px)]"}`}
              >
                {game.title}
              </span>
            ) : null}
            {small ? null : (
              <span className="relative mt-1.5 font-mono text-[clamp(9px,5cqw,14px)] tracking-widest uppercase opacity-80">
                {game.firstReleasedOn?.slice(0, 4) ?? "memcard"}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function titleHash(title: string) {
  let hash = 0;
  for (const c of title) hash = (hash * 31 + (c.codePointAt(0) ?? 0)) >>> 0;
  return hash;
}

/** A stable colour per title for the no-art label; dark enough for light text (≥ 4.5:1 at its lightest). */
function placeholderStyle(title: string): CSSProperties {
  const hue = titleHash(title) % 360;
  return {
    background: `linear-gradient(160deg, hsl(${hue} 42% 30%), hsl(${(hue + 40) % 360} 48% 13%))`,
    "--label-accent": `hsl(${(hue + 180) % 360} 70% 62%)`,
  } as CSSProperties;
}

/** 8×8 pixel drawings for no-art labels: a sword, a star, a heart, a gem, a ghost, a key. */
const MOTIFS = [
  ["......##", ".....###", "....###.", "#..###..", ".####...", "..##....", ".#.#....", "#...#..."],
  ["...##...", "...##...", "########", ".######.", "..####..", ".##..##.", "##....##", "........"],
  [".##..##.", "########", "########", "########", ".######.", "..####..", "...##...", "........"],
  ["..####..", ".#.##.#.", "########", ".######.", "..####..", "...##...", "........", "........"],
  ["..####..", ".######.", "##.##.##", "########", "########", "########", "#.#..#.#", "........"],
  [".###....", "#...#...", "#...#...", ".#######", "......#.", ".....##.", "......#.", "........"],
];

/** One SVG path with a 1×1 square per "#". */
function pixelPath(rows: string[]) {
  return rows
    .flatMap((row, y) => [...row].map((c, x) => (c === "#" ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
}

function PixelMotif({ title, className }: { title: string; className: string }) {
  const rows = MOTIFS[(titleHash(title) >>> 8) % MOTIFS.length] ?? [];
  return (
    <svg
      viewBox="0 0 8 8"
      aria-hidden="true"
      shapeRendering="crispEdges"
      className={`relative self-end text-[var(--label-accent)] opacity-90 ${className}`}
    >
      <path d={pixelPath(rows)} fill="currentColor" />
    </svg>
  );
}

/** "RPG · 2022", or "★ GOTY · 2022 · RPG" for award winners. */
export function metaLine(game: CardGame) {
  const genre = genreStyle(game.primaryGenre).short;
  const year = game.firstReleasedOn?.slice(0, 4);
  if (game.goty) return ["★ GOTY", year, genre].filter(Boolean).join(" · ");
  return [genre, year].filter(Boolean).join(" · ");
}

const widths = {
  sm: "w-14",
  md: "w-32 sm:w-36",
  pile: "w-44 sm:w-52 [@media(max-height:700px)]:w-36",
  tile: "w-full",
  pick: "w-full",
  fill: "w-full",
} as const;

/**
 * A game as a memory card: a thick frame in its genre's colour (foil for Game
 * of the Year winners), the cover art inset with the same notch, and a label
 * with title, genre and year. Clicking it morphs the card into the game
 * page's cover (see MorphLink). Pass `eager` for cards visible on first paint.
 * The small ones (`tile` fills its cell of a dense grid), those in the pile to rate (RateDeck) and
 * those to pick from (PickPlayed) go without the label. `mark` goes on a corner of the art. Among
 * other games of its series, `within` is the series' name, which its label needn't repeat.
 */
export function GameCard({
  game,
  size = "md",
  link = true,
  showStore = true,
  eager = false,
  mark,
  within,
}: {
  game: CardGame;
  size?: keyof typeof widths;
  link?: boolean;
  showStore?: boolean;
  eager?: boolean;
  mark?: ReactNode;
  within?: string;
}) {
  const frame = frameFor(game);
  const small = size === "sm" || size === "tile";
  const label = !small && size !== "pile" && size !== "pick";
  const { start, rest } = titleWithin(game.title, within);
  const body = (
    <div
      className={`relative ${frame.className} ${small ? "notch-sm p-[3px]" : `notch p-[7px] ${label ? "pb-0" : ""}`}`}
      style={frame.style}
    >
      <div className="relative">
        <Artwork
          game={game}
          small={small}
          titled={size !== "sm"}
          eager={eager}
          sizes={CARD_SIZES[size]}
        />
        {mark ? <span className="absolute right-1.5 bottom-1.5 leading-none">{mark}</span> : null}
      </div>
      {label ? (
        <div className="px-0.5 pt-2 pb-2">
          <span className="flex font-game text-[15px] leading-tight">
            {start ? <span className="min-w-0 truncate whitespace-pre">{start}</span> : null}
            <span className="max-w-full shrink-0 truncate">{rest}</span>
          </span>
          <span className="mt-0.5 block truncate font-mono text-[10px] tracking-tight">
            {metaLine(game)}
          </span>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className={`game-card relative shrink-0 ${widths[size]}`}>
      {link ? (
        <MorphLink
          href={`/games/${game.slug}`}
          name={coverTransitionName(game.slug)}
          title={game.title}
          // Search engines are told of games with art only (core/sitemap.ts): the others say little.
          rel={game.coverUrl ? undefined : "nofollow"}
        >
          {body}
        </MorphLink>
      ) : (
        body
      )}
      {showStore && !small && game.steamUrl ? (
        <a
          href={game.steamUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="store-chip absolute top-3.5 left-3.5 inline-flex min-h-6 min-w-6 items-center justify-center rounded-sm bg-ink/85 px-1.5 font-mono text-[10px] font-semibold text-paper backdrop-blur-sm hover:bg-ink"
          aria-label={t("store.openOn", { store: "Steam", title: game.title })}
        >
          Steam ↗
        </a>
      ) : null}
    </div>
  );
}

/** A thumbnail-sized card (frame + cover) for menus and lists; no link, no label. */
export function MiniCard({
  game,
  className = "w-9",
  sizes = PHONE_THUMB,
}: {
  game: CardGame;
  className?: string;
  /** How wide it's drawn, where that's more than 56 pixels. */
  sizes?: string;
}) {
  const frame = frameFor(game);
  return (
    <div
      aria-hidden="true"
      className={`notch-sm shrink-0 p-[2px] ${frame.className} ${className}`}
      style={frame.style}
    >
      <Artwork
        // The thumbnail is hidden from screen readers; the title still picks the placeholder colour.
        game={game}
        small
        sizes={sizes}
      />
    </div>
  );
}

/**
 * The large cover on a game page: same frame, artwork at its native ratio.
 * The frame and the art are one morph target, like the card they grow from,
 * so they travel as one piece instead of the picture flying on its own.
 */
export function GameCover({ game }: { game: CardGame }) {
  const frame = frameFor(game);
  return (
    <ViewTransition name={coverTransitionName(game.slug)} share="cover-morph" default="none">
      <div>
        <div className={`notch relative p-2.5 ${frame.className}`} style={frame.style}>
          <Artwork game={game} native />
        </div>
      </div>
    </ViewTransition>
  );
}

/**
 * `played` is what the reader has played of them, by id, with their ratings: those get a mark.
 * Those that came or come out after `datesAfter` say when, and those in `sales`, by id, what they
 * cost. `within` is the series they're all in.
 */
export function GameGrid({
  games,
  played,
  datesAfter,
  sales,
  within,
}: {
  games: (CardGame & { id: string })[];
  played?: Map<string, number | null>;
  datesAfter?: string;
  sales?: Map<string, Sale>;
  within?: string;
}) {
  return (
    <ul className="appear grid grid-cols-2 gap-4 min-[420px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
      {games.map((g, i) => {
        const sale = sales?.get(g.id);
        return (
          <li key={g.slug}>
            <GameCard
              game={g}
              size="fill"
              eager={i < EAGER_IN_GRID}
              mark={played?.has(g.id) ? <PlayedMark rating={played.get(g.id) ?? null} /> : null}
              within={within}
            />
            {datesAfter && g.firstReleasedOn && g.firstReleasedOn > datesAfter ? (
              <ReleaseDay date={g.firstReleasedOn} />
            ) : null}
            {sale ? <SaleTag sale={sale} /> : null}
          </li>
        );
      })}
    </ul>
  );
}
