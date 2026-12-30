/** Widths of the small copies of our own covers (scripts/cover-sizes.mjs makes them). */
export const COVER_WIDTHS = [160, 320] as const;

const OWN_COVER = /^\/covers\/([^/]+\.webp)$/;
const IGDB_COVER = /^(https:\/\/images\.igdb\.com\/igdb\/image\/upload\/)t_cover_big(\/.+)$/;

/** Whether it's one of the labels we drew, not official art (scripts/labels). */
export const isOwnLabel = (url: string | null) => Boolean(url?.startsWith("/covers/label-"));

/**
 * For a few of someone's games with nothing but their covers: those that have one first, in the
 * order they came. A scene of its genre (sceneFor) doesn't say which game it is.
 */
export const artFirst = <Game extends { coverUrl: string | null }>(games: Game[]) => [
  ...games.filter((game) => game.coverUrl),
  ...games.filter((game) => !game.coverUrl),
];

/** The smallest file there is of a cover. */
export function smallCover(url: string) {
  const { src, srcSet } = coverSources(url);
  return srcSet?.split(" ", 1)[0] ?? src;
}

/**
 * Where the browser gets a cover, in the sizes that already exist. Nothing is resized when it's
 * asked for: hosts count every picture and size they resize, and a catalogue this big goes
 * through a month's allowance in days.
 *
 * - Our own covers have small copies next to them.
 * - IGDB keeps each cover in several sizes.
 * - Steam's is a single 300×450 file.
 */
export function coverSources(url: string): { src: string; srcSet?: string } {
  const own = OWN_COVER.exec(url);
  if (own) {
    const small = COVER_WIDTHS.map((w) => `/covers/w${w}/${own[1]} ${w}w`);
    return { src: url, srcSet: [...small, `${url} 600w`].join(", ") };
  }
  const igdb = IGDB_COVER.exec(url);
  if (igdb) {
    const at = (size: string) => `${igdb[1]}${size}${igdb[2]}`;
    return {
      src: url,
      srcSet: `${at("t_cover_small")} 90w, ${url} 264w, ${at("t_cover_big_2x")} 528w`,
    };
  }
  return { src: url };
}
