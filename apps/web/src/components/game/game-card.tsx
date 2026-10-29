import { genreStyle } from "@memcard/core/genres";
import Image from "next/image";
import { type CSSProperties, ViewTransition } from "react";
import { t } from "@/lib/i18n";
import { CARD_PATH } from "../layout/logo";
import { MorphLink } from "./morph-link";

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
    ? { className: "holo", style: { color: "#1b1a17" } as CSSProperties, genre: style.short }
    : {
        className: "",
        style: { background: style.frame, color: style.onFrame } as CSSProperties,
        genre: style.short,
      };
}

/** Shared name for the cover morph between a card and its game page. */
export const coverTransitionName = (slug: string) => `cover-${slug}`;

/**
 * The cover art in a thin black border, cut with the same diagonal corner as
 * the card around it.
 */
/**
 * What each card size really measures, for `sizes`, so the browser downloads
 * a cover close to the size shown (a phone's home rows were fetching covers
 * more than twice their drawn width).
 */
const CARD_SIZES = {
  sm: "56px",
  md: "(min-width: 640px) 144px, 128px",
  fill: "(min-width: 1024px) 170px, (min-width: 640px) 22vw, 45vw",
} as const;

function Artwork({
  game,
  native = false,
  small = false,
  eager = false,
  sizes = CARD_SIZES.fill,
}: {
  game: CardGame;
  native?: boolean;
  small?: boolean;
  eager?: boolean;
  sizes?: string;
}) {
  return (
    <div className={`bg-[#0d0c0b] ${small ? "notch-art-sm p-px" : "notch-art p-[2px]"}`}>
      <div className={`overflow-hidden bg-[#0d0c0b] ${small ? "notch-art-sm" : "notch-art"}`}>
        {game.coverUrl ? (
          native ? (
            <Image
              src={game.coverUrl}
              alt={game.title}
              width={600}
              height={900}
              sizes="(min-width: 768px) 208px, 192px"
              priority
              className="block h-auto w-full"
            />
          ) : (
            <div className="relative aspect-[3/4] w-full">
              <Image
                src={game.coverUrl}
                alt={game.title}
                fill
                sizes={sizes}
                loading={eager ? "eager" : "lazy"}
                className="object-cover"
              />
            </div>
          )
        ) : (
          // No art yet (many console games): a placeholder in a colour of its own, so a
          // row of them doesn't read as broken images, with the title set inside.
          <div
            role="img"
            aria-label={game.title}
            className={`relative flex aspect-[3/4] w-full flex-col justify-end text-[#f4efe6] ${small ? "p-1" : "p-2"}`}
            style={placeholderStyle(game.title)}
          >
            <svg
              viewBox="0 0 96 102"
              aria-hidden="true"
              className={`absolute opacity-25 ${small ? "top-1 left-1 w-3" : "top-2.5 left-2.5 w-6"}`}
            >
              <path d={CARD_PATH} fill="currentColor" />
            </svg>
            {small ? null : (
              <span className="line-clamp-4 font-game text-sm leading-tight">{game.title}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** A stable colour per title for the no-art placeholder; dark enough for light text (≥ 4.5:1 at its lightest). */
function placeholderStyle(title: string): CSSProperties {
  let hash = 0;
  for (const c of title) hash = (hash * 31 + (c.codePointAt(0) ?? 0)) >>> 0;
  const hue = hash % 360;
  return {
    background: `linear-gradient(160deg, hsl(${hue} 38% 30%), hsl(${(hue + 40) % 360} 45% 14%))`,
  };
}

/** "RPG · 2022", or "★ GOTY · 2022 · RPG" for award winners. */
function metaLine(game: CardGame, genre: string) {
  const year = game.firstReleasedOn?.slice(0, 4);
  if (game.goty) return ["★ GOTY", year, genre].filter(Boolean).join(" · ");
  return [genre, year].filter(Boolean).join(" · ");
}

const widths = { sm: "w-14", md: "w-32 sm:w-36", fill: "w-full" } as const;

/**
 * A game as a memory card: a thick frame in its genre's colour (foil for Game
 * of the Year winners), the cover art inset with the same notch, and a label
 * with title, genre and year. Clicking it morphs the card into the game
 * page's cover (see MorphLink). Pass `eager` for cards visible on first paint.
 */
export function GameCard({
  game,
  size = "md",
  link = true,
  showStore = true,
  eager = false,
}: {
  game: CardGame;
  size?: keyof typeof widths;
  link?: boolean;
  showStore?: boolean;
  eager?: boolean;
}) {
  const frame = frameFor(game);
  const small = size === "sm";
  const body = (
    <div
      className={`relative ${frame.className} ${small ? "notch-sm p-[3px]" : "notch p-[7px] pb-0"}`}
      style={frame.style}
    >
      <Artwork game={game} small={small} eager={eager} sizes={CARD_SIZES[size]} />
      {small ? null : (
        <div className="px-0.5 pt-2 pb-2">
          <span className="block truncate font-game text-[15px] leading-tight">{game.title}</span>
          <span className="mt-0.5 block truncate font-mono text-[10px] tracking-tight">
            {metaLine(game, frame.genre)}
          </span>
        </div>
      )}
    </div>
  );

  return (
    <div className={`game-card relative shrink-0 ${widths[size]}`}>
      {link ? (
        <MorphLink
          href={`/games/${game.slug}`}
          name={coverTransitionName(game.slug)}
          title={game.title}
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
  sizes,
}: {
  game: CardGame;
  className?: string;
  /** How wide it's drawn, for a width class that isn't a fixed size (`w-1/4`). */
  sizes?: string;
}) {
  const frame = frameFor(game);
  // A fixed width class says how big it's drawn (w-9 is 36px), so the cover isn't fetched too small.
  const fixed = className.match(/\bw-(\d+)(?![\d/])/)?.[1];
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
        sizes={sizes ?? `${fixed ? Number(fixed) * 4 : 56}px`}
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

/** The first rows load immediately; the rest lazily as you scroll. */
const EAGER_CARDS = 12;

export function GameGrid({ games }: { games: CardGame[] }) {
  return (
    <ul className="appear grid grid-cols-2 gap-4 min-[420px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
      {games.map((g, i) => (
        <li key={g.slug}>
          <GameCard game={g} size="fill" eager={i < EAGER_CARDS} />
        </li>
      ))}
    </ul>
  );
}
