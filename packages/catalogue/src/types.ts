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
  developers: NamedRef[];
  publishers: NamedRef[];
  /** Exact store pages. Only verified links belong here; search links are derived later. */
  links: StoreLink[];
}

/** A source of game data. IGDB is one; the seed catalogue is another. */
export interface GameProvider {
  readonly name: string;
  /** Yields pages of games, optionally only those changed since a date. */
  fetchGames(options?: { updatedSince?: Date }): AsyncIterable<CatalogueGame[]>;
}
