import { storeKindForUrl } from "./links.ts";
import { tagRef } from "./tags.ts";
import type { CatalogueGame, GameKind, GameProvider } from "./types.ts";

const API_URL = "https://api.igdb.com/v4";
const TOKEN_URL = "https://id.twitch.tv/oauth2/token";
const PAGE_SIZE = 500; // IGDB maximum
/** IGDB allows 4 requests per second; stay slightly under. */
const MIN_INTERVAL_MS = 275;

/**
 * IGDB game types. The ids follow IGDB's former `category` enum, which
 * `game_type` replaced; verify against /game_types if imports look wrong.
 */
const GAME_TYPE_KIND: Record<number, GameKind> = {
  0: "main",
  1: "dlc",
  2: "expansion",
  3: "bundle",
  4: "expansion",
  8: "remake",
  9: "remaster",
  10: "main",
  11: "port",
};

const GAME_FIELDS = [
  "slug",
  "name",
  "summary",
  "cover.image_id",
  "first_release_date",
  "game_type",
  "parent_game",
  "version_parent",
  "total_rating_count",
  "hypes",
  "updated_at",
  "platforms.slug",
  "platforms.name",
  "platforms.abbreviation",
  "genres.slug",
  "genres.name",
  "involved_companies.developer",
  "involved_companies.publisher",
  "involved_companies.company.slug",
  "involved_companies.company.name",
  "websites.url",
  "player_perspectives.name",
  "game_modes.name",
  "themes.name",
].join(",");

/** IGDB perspective, mode and theme names mapped onto our label vocabulary (see tags.ts). */
const IGDB_TAGS: Record<string, string> = {
  "First person": "first-person",
  "Third person": "third-person",
  "Bird view / Isometric": "isometric",
  "Side view": "side-view",
  "Virtual Reality": "virtual-reality",
  "Single player": "single-player",
  Multiplayer: "online-multiplayer",
  "Co-operative": "co-op",
  "Split screen": "split-screen",
  "Massively Multiplayer Online (MMO)": "mmo",
  "Battle Royale": "battle-royale",
  Fantasy: "fantasy",
  "Science fiction": "sci-fi",
  Horror: "horror",
  Survival: "survival",
  Historical: "historical",
  Stealth: "stealth",
  Comedy: "funny",
  Sandbox: "sandbox",
  "Open world": "open-world",
  Mystery: "mystery",
};

interface IgdbNamed {
  slug: string;
  name: string;
  abbreviation?: string;
}

export interface IgdbGame {
  id: number;
  slug: string;
  name: string;
  summary?: string;
  cover?: { image_id: string };
  first_release_date?: number;
  game_type?: number;
  parent_game?: number;
  version_parent?: number;
  total_rating_count?: number;
  hypes?: number;
  platforms?: IgdbNamed[];
  genres?: IgdbNamed[];
  involved_companies?: { developer: boolean; publisher: boolean; company?: IgdbNamed }[];
  websites?: { url: string }[];
  player_perspectives?: { name: string }[];
  game_modes?: { name: string }[];
  themes?: { name: string }[];
}

export function mapIgdbGame(g: IgdbGame): CatalogueGame {
  const companies = g.involved_companies ?? [];
  const named = (items: (IgdbNamed | undefined)[]) =>
    items.flatMap((i) => (i?.slug && i.name ? [{ slug: i.slug, name: i.name }] : []));
  return {
    externalId: String(g.id),
    slug: g.slug,
    title: g.name,
    summary: g.summary ?? "",
    coverUrl: g.cover
      ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${g.cover.image_id}.jpg`
      : null,
    firstReleasedOn: g.first_release_date
      ? new Date(g.first_release_date * 1000).toISOString().slice(0, 10)
      : null,
    kind: GAME_TYPE_KIND[g.game_type ?? 0] ?? "other",
    parentExternalId: g.parent_game
      ? String(g.parent_game)
      : g.version_parent
        ? String(g.version_parent)
        : null,
    popularity: (g.total_rating_count ?? 0) + (g.hypes ?? 0),
    platforms: (g.platforms ?? []).map((p) => ({
      slug: p.slug,
      name: p.name,
      abbreviation: p.abbreviation ?? null,
    })),
    genres: named(g.genres ?? []),
    developers: named(companies.filter((c) => c.developer).map((c) => c.company)),
    publishers: named(companies.filter((c) => c.publisher).map((c) => c.company)),
    // IGDB lists genres in no particular order; the first is a reasonable guess.
    primaryGenre: g.genres?.[0]?.slug ?? null,
    tags: [...(g.player_perspectives ?? []), ...(g.game_modes ?? []), ...(g.themes ?? [])].flatMap(
      (x) => {
        const ref = IGDB_TAGS[x.name] ? tagRef(IGDB_TAGS[x.name] as string) : null;
        return ref ? [ref] : [];
      },
    ),
    links: (g.websites ?? []).flatMap((w) => {
      const kind = storeKindForUrl(w.url);
      return kind ? [{ kind, url: w.url }] : [];
    }),
  };
}

type Fetch = typeof fetch;

export interface IgdbOptions {
  clientId: string;
  clientSecret: string;
  fetch?: Fetch;
  /** Injected for tests. */
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
}

export class IgdbProvider implements GameProvider {
  readonly name = "igdb";
  private token: { value: string; expiresAt: number } | null = null;
  private lastRequestAt = 0;
  private readonly fetch: Fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: IgdbOptions) {
    this.fetch = options.fetch ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  static fromEnv(env = process.env): IgdbProvider | null {
    if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET) return null;
    return new IgdbProvider({
      clientId: env.TWITCH_CLIENT_ID,
      clientSecret: env.TWITCH_CLIENT_SECRET,
    });
  }

  async *fetchGames(options: { updatedSince?: Date } = {}): AsyncIterable<CatalogueGame[]> {
    let lastId = 0;
    const since = options.updatedSince
      ? ` & updated_at > ${Math.floor(options.updatedSince.getTime() / 1000)}`
      : "";
    while (true) {
      const body = `fields ${GAME_FIELDS}; where id > ${lastId}${since}; sort id asc; limit ${PAGE_SIZE};`;
      const page = await this.query<IgdbGame[]>("games", body);
      if (page.length === 0) return;
      lastId = page[page.length - 1]?.id ?? lastId;
      yield page.map(mapIgdbGame);
      if (page.length < PAGE_SIZE) return;
    }
  }

  async query<T>(endpoint: string, body: string): Promise<T> {
    const maxRetries = this.options.maxRetries ?? 5;
    for (let attempt = 0; ; attempt++) {
      await this.throttle();
      const response = await this.fetch(`${API_URL}/${endpoint}`, {
        method: "POST",
        headers: {
          "Client-ID": this.options.clientId,
          Authorization: `Bearer ${await this.accessToken()}`,
          Accept: "application/json",
        },
        body,
      });
      if (response.ok) return (await response.json()) as T;
      if (response.status === 401 && attempt === 0) {
        this.token = null;
        continue;
      }
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt >= maxRetries) {
        throw new Error(`IGDB ${endpoint} failed: ${response.status} ${await response.text()}`);
      }
      await this.sleep(Math.min(30_000, 500 * 2 ** attempt));
    }
  }

  private async throttle() {
    const wait = this.lastRequestAt + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await this.sleep(wait);
    this.lastRequestAt = Date.now();
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    const params = new URLSearchParams({
      client_id: this.options.clientId,
      client_secret: this.options.clientSecret,
      grant_type: "client_credentials",
    });
    const response = await this.fetch(`${TOKEN_URL}?${params}`, { method: "POST" });
    if (!response.ok) throw new Error(`Twitch token request failed: ${response.status}`);
    const json = (await response.json()) as { access_token: string; expires_in: number };
    this.token = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
    return this.token.value;
  }
}
