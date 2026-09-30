import { genreStyle } from "@memcard/core/genres";
import Link from "next/link";
import { type CSSProperties, type ReactNode, ViewTransition } from "react";
import { t } from "@/lib/i18n";

export interface CardGame {
  slug: string;
  title: string;
  coverUrl: string | null;
  firstReleasedOn?: string | null;
  steamUrl?: string | null;
  /** Main genre slug; decides the frame colour. */
  primaryGenre?: string | null;
  /** Set for Game of the Year winners; they get the holographic frame. */
  gotyYear?: number | null;
}

/** Frame and text colour for a game: its genre's colour, or foil for award winners. */
export function frameFor(game: Pick<CardGame, "primaryGenre" | "gotyYear">) {
  const style = genreStyle(game.primaryGenre);
  return game.gotyYear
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
function Artwork({
  game,
  native = false,
  small = false,
}: {
  game: CardGame;
  native?: boolean;
  small?: boolean;
}) {
  return (
    <div className={`bg-[#0d0c0b] ${small ? "notch-art-sm p-px" : "notch-art p-[2px]"}`}>
      <div className={`overflow-hidden ${small ? "notch-art-sm" : "notch-art"}`}>
        {game.coverUrl ? (
          // biome-ignore lint/performance/noImgElement: covers are pre-sized WebP files or provider CDN images
          <img
            src={game.coverUrl}
            alt={game.title}
            loading="lazy"
            decoding="async"
            className={`block w-full bg-line ${native ? "h-auto" : "aspect-[3/4] object-cover"}`}
          />
        ) : (
          // No art yet: the title set large.
          <div
            role="img"
            aria-label={game.title}
            className="flex aspect-[3/4] w-full items-end bg-ink p-2 text-paper"
          >
            <span className="font-game text-sm leading-tight">{game.title}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function Morph({
  slug,
  enabled,
  children,
}: {
  slug: string;
  enabled: boolean;
  children: ReactNode;
}) {
  if (!enabled) return <>{children}</>;
  return (
    <ViewTransition name={coverTransitionName(slug)} share="cover-morph" default="none">
      {children}
    </ViewTransition>
  );
}

/** "RPG · 2022", or "★ GOTY 2022 · RPG" for award winners. */
function metaLine(game: CardGame, genre: string) {
  const year = game.firstReleasedOn?.slice(0, 4);
  if (game.gotyYear) return [`★ GOTY ${game.gotyYear}`, genre].filter(Boolean).join(" · ");
  return [genre, year].filter(Boolean).join(" · ");
}

const widths = { sm: "w-14", md: "w-32 sm:w-36", fill: "w-full" } as const;

/**
 * A game as a memory card: a thick frame in its genre's colour (foil for Game
 * of the Year winners), the cover art inset with the same notch, and a label
 * with title, genre and year. `morph` names the art for the view transition
 * into the game page; only set it where the game appears once on the page.
 */
export function GameCard({
  game,
  size = "md",
  link = true,
  morph = false,
  showStore = true,
  index,
}: {
  game: CardGame;
  size?: keyof typeof widths;
  link?: boolean;
  morph?: boolean;
  showStore?: boolean;
  /** Position in a list, used to stagger the entrance animation. */
  index?: number;
}) {
  const frame = frameFor(game);
  const small = size === "sm";
  const body = (
    <div
      className={`relative ${frame.className} ${small ? "notch-sm p-[3px]" : "notch p-[7px] pb-0"}`}
      style={frame.style}
    >
      <Morph slug={game.slug} enabled={morph}>
        <Artwork game={game} small={small} />
      </Morph>
      {small ? null : (
        <div className="px-0.5 pt-2 pb-2">
          <span className="block truncate font-game text-[15px] leading-tight">{game.title}</span>
          <span className="mt-0.5 block truncate font-mono text-[10px] tracking-tight opacity-80">
            {metaLine(game, frame.genre)}
          </span>
        </div>
      )}
    </div>
  );

  return (
    <div
      className={`game-card relative shrink-0 ${widths[size]}`}
      style={index === undefined ? undefined : ({ "--i": index } as CSSProperties)}
    >
      {link ? (
        <Link href={`/games/${game.slug}`} className="block rounded-sm" title={game.title}>
          {body}
        </Link>
      ) : (
        body
      )}
      {showStore && !small && game.steamUrl ? (
        <a
          href={game.steamUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="store-chip absolute top-3.5 left-3.5 rounded-sm bg-ink/85 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-paper backdrop-blur-sm hover:bg-ink"
          aria-label={t("store.openOn", { store: "Steam", title: game.title })}
        >
          Steam ↗
        </a>
      ) : null}
    </div>
  );
}

/** The large cover on a game page: same frame, artwork at its native ratio, morph target. */
export function GameCover({ game }: { game: CardGame }) {
  const frame = frameFor(game);
  return (
    <div className={`notch relative p-2.5 ${frame.className}`} style={frame.style}>
      <Morph slug={game.slug} enabled>
        <Artwork game={game} native />
      </Morph>
    </div>
  );
}

export function GameGrid({ games, morph = false }: { games: CardGame[]; morph?: boolean }) {
  return (
    <ul className="appear grid grid-cols-2 gap-4 min-[420px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
      {games.map((g) => (
        <li key={g.slug}>
          <GameCard game={g} size="fill" morph={morph} />
        </li>
      ))}
    </ul>
  );
}
