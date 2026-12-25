export type GameKind =
  | "main"
  | "dlc"
  | "expansion"
  | "remake"
  | "remaster"
  | "port"
  | "bundle"
  | "other";

export type StoreKind =
  | "steam"
  | "epic"
  | "gog"
  | "playstation"
  | "xbox"
  | "nintendo"
  | "itch"
  | "official";

export interface StoreLink {
  kind: StoreKind;
  url: string;
}

export type TagCategory =
  | "perspective"
  | "players"
  | "style"
  | "setting"
  | "look"
  | "content"
  | "rating"
  | "award";

export interface TagRef {
  slug: string;
  name: string;
  category: TagCategory;
}

export interface NamedRef {
  slug: string;
  name: string;
}

/** A game as any provider describes it, before it is stored under our own ids. */
export interface CatalogueGame {
  externalId: string;
  slug: string;
  title: string;
  summary: string;
  coverUrl: string | null;
  /** ISO date, YYYY-MM-DD. */
  firstReleasedOn: string | null;
  kind: GameKind;
  parentExternalId: string | null;
  popularity: number;
  platforms: (NamedRef & { abbreviation?: string | null })[];
  genres: NamedRef[];
  /** Slug of the genre that best describes the game (decides its card colour). */
  primaryGenre: string | null;
  /** Labels beyond genre: perspective, players, style, setting, look, content, rating, award. */
  tags: TagRef[];
  developers: NamedRef[];
  publishers: NamedRef[];
  /** Exact store pages. Only verified links belong here; search links are derived later. */
  links: StoreLink[];
}

/** That a game, by its provider's id, is in a series: "Dark Souls III" in "Dark Souls". */
export interface InSeries {
  externalId: string;
  series: NamedRef;
}

/** A source of game data. IGDB is one; the seed catalogue is another. */
export interface GameProvider {
  readonly name: string;
  /**
   * Games the last fetch found that don't belong in the catalogue at all
   * (software, adult-only). Copies already stored are pruned after a sync.
   */
  readonly unsuitable?: { externalIds: string[]; steamAppIds: number[] };
  /** Yields pages of games, optionally only those changed since a date. */
  fetchGames(options?: { updatedSince?: Date }): AsyncIterable<CatalogueGame[]>;
  /** Every series this source knows, game by game (`syncSeries`). */
  fetchSeries?(): Promise<InSeries[]>;
}
