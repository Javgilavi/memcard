import Link from "next/link";
import { type CSSProperties, ViewTransition } from "react";
import { t } from "@/lib/i18n";

export interface CardGame {
  slug: string;
  title: string;
  coverUrl: string | null;
  firstReleasedOn?: string | null;
  steamUrl?: string | null;
}

/**
 * Frame colours from the brand palette, each with a text colour that keeps
 * contrast. A game always gets the same one, so it is recognisable across pages.
 */
const FRAMES = [
  { frame: "var(--signal)", onFrame: "var(--on-signal)" },
  { frame: "var(--teal)", onFrame: "var(--paper)" },
  { frame: "var(--ink)", onFrame: "var(--paper)" },
  { frame: "var(--amber)", onFrame: "#1b1a17" },
];

export function frameFor(slug: string) {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return FRAMES[Math.abs(h) % FRAMES.length] as (typeof FRAMES)[number];
}

/** Shared name for the cover morph between a card and its game page. */
export const coverTransitionName = (slug: string) => `cover-${slug}`;

function Artwork({ game, native = false }: { game: CardGame; native?: boolean }) {
  if (game.coverUrl) {
    return (
      // biome-ignore lint/performance/noImgElement: covers are pre-sized WebP files or provider CDN images
      <img
        src={game.coverUrl}
        alt={game.title}
        loading="lazy"
        decoding="async"
        className={`block w-full bg-line ${native ? "h-auto" : "aspect-[3/4] object-cover"}`}
      />
    );
  }
  // No art yet: the title set large on the frame colour.
  return (
    <div role="img" aria-label={game.title} className="flex aspect-[3/4] w-full items-end p-2">
      <span className="font-display text-sm leading-tight font-bold">{game.title}</span>
    </div>
  );
}

const widths = { sm: "w-14", md: "w-32 sm:w-36", fill: "w-full" } as const;

/**
 * A game as a memory card: a thick frame in the game's colour, the cover art
 * inset, and a label strip with title and year. `morph` names the artwork for
 * the view transition into the game page; only set it where the game appears
 * once on the page (names must be unique).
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
  const { frame, onFrame } = frameFor(game.slug);
  const small = size === "sm";
  const artwork = (
    <div className={`overflow-hidden ${small ? "rounded-[2px]" : "rounded-[3px]"}`}>
      <Artwork game={game} />
    </div>
  );
  const body = (
    <div
      className={`${small ? "notch-sm p-[3px]" : "notch p-[6px] pb-0"}`}
      style={{ background: frame, color: onFrame }}
    >
      {morph ? (
        <ViewTransition name={coverTransitionName(game.slug)} share="cover-morph" default="none">
          {artwork}
        </ViewTransition>
      ) : (
        artwork
      )}
      {small ? null : (
        <div className="flex items-baseline justify-between gap-2 px-0.5 py-1.5">
          <span className="truncate font-display text-[13px] leading-tight font-bold">
            {game.title}
          </span>
          {game.firstReleasedOn ? (
            <span className="shrink-0 font-mono text-[10px] opacity-75">
              {game.firstReleasedOn.slice(0, 4)}
            </span>
          ) : null}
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
          className="store-chip absolute top-3 left-3 rounded-sm bg-ink/85 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-paper backdrop-blur-sm hover:bg-ink"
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
  const { frame } = frameFor(game.slug);
  return (
    <div className="notch p-2" style={{ background: frame }}>
      <ViewTransition name={coverTransitionName(game.slug)} share="cover-morph" default="none">
        <div className="overflow-hidden rounded-[3px]">
          <Artwork game={game} native />
        </div>
      </ViewTransition>
    </div>
  );
}

export function GameGrid({ games, morph = false }: { games: CardGame[]; morph?: boolean }) {
  return (
    <ul className="stagger grid grid-cols-2 gap-4 min-[420px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
      {games.map((g, i) => (
        <li key={g.slug} style={{ "--i": i } as CSSProperties}>
          <GameCard game={g} size="fill" morph={morph} />
        </li>
      ))}
    </ul>
  );
}
