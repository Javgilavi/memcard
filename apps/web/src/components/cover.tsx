import Link from "next/link";

interface CoverGame {
  slug: string;
  title: string;
  coverUrl: string | null;
  firstReleasedOn?: string | null;
}

const sizes = {
  sm: "w-14",
  md: "w-28 sm:w-32",
  lg: "w-40 sm:w-48",
  fill: "w-full",
} as const;

/** Generated cover colours from the brand palette, each with a text colour that keeps contrast. */
const GENERATED = [
  { background: "var(--signal)", color: "var(--on-signal)" },
  { background: "var(--teal)", color: "var(--paper)" },
  { background: "var(--ink)", color: "var(--paper)" },
  { background: "var(--amber)", color: "#1b1a17" },
];

function hash(text: string) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

/**
 * Game cover with the notched corner. In lists and grids every cover sits in
 * the same 3:4 frame so rows line up; `native` shows the whole artwork at its
 * own ratio (the game page). Games without art get a generated cover: the
 * title set in the display face on a brand colour.
 */
export function Cover({
  game,
  size = "md",
  link = true,
  native = false,
}: {
  game: CoverGame;
  size?: keyof typeof sizes;
  link?: boolean;
  native?: boolean;
}) {
  const inner = game.coverUrl ? (
    // biome-ignore lint/performance/noImgElement: covers are pre-sized WebP or provider CDN images
    <img
      src={game.coverUrl}
      alt={game.title}
      loading="lazy"
      decoding="async"
      className={`block w-full bg-line ${native ? "h-auto" : "aspect-[3/4] object-cover"}`}
    />
  ) : (
    <div
      role="img"
      aria-label={game.title}
      className="flex aspect-[3/4] w-full flex-col justify-between p-2"
      style={GENERATED[hash(game.slug) % GENERATED.length]}
    >
      <span
        className={`font-display font-bold leading-tight ${size === "sm" ? "text-[8px]" : "text-sm"}`}
      >
        {game.title}
      </span>
      {size !== "sm" && game.firstReleasedOn ? (
        <span className="font-mono text-[10px] opacity-80">{game.firstReleasedOn.slice(0, 4)}</span>
      ) : null}
    </div>
  );
  const frame = `notch${size === "sm" ? "-sm" : ""} block shrink-0 overflow-hidden rounded-sm ${sizes[size]}`;
  return link ? (
    <Link
      href={`/games/${game.slug}`}
      className={`${frame} transition hover:opacity-90`}
      title={game.title}
    >
      {inner}
    </Link>
  ) : (
    <div className={frame}>{inner}</div>
  );
}

export function CoverGrid({ games }: { games: CoverGame[] }) {
  return (
    <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
      {games.map((g) => (
        <li key={g.slug}>
          <Cover game={g} size="fill" />
        </li>
      ))}
    </ul>
  );
}
