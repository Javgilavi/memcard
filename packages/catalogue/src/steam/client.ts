/**
 * Public Steam endpoints used to discover and describe games. None need an
 * API key. Requests are spaced out and retried politely.
 */

type Fetch = typeof fetch;

export interface SteamItem {
  appid: number;
  item_type?: number;
  /** App type within the store: 0 game, 6 software/application. */
  type?: number;
  success?: number;
  visible?: boolean;
  name: string;
  store_url_slug?: string;
  tagids?: number[];
  tags?: { tagid: number; weight: number }[];
  categories?: { supported_player_categoryids?: number[] };
  reviews?: { summary_filtered?: { review_count?: number; percent_positive?: number } };
  basic_info?: {
    short_description?: string;
    developers?: { name: string }[];
    publishers?: { name: string }[];
  };
  release?: {
    steam_release_date?: number;
    original_release_date?: number;
    is_coming_soon?: boolean;
    /** How a page shows the date of a game to come: "date_full", "date_year", "text_comingsoon"… */
    coming_soon_display?: string;
  };
  assets?: {
    asset_url_format?: string;
    library_capsule?: string;
    library_capsule_2x?: string;
  };
  platforms?: { windows?: boolean; mac?: boolean; vr_support?: Record<string, unknown> };
  game_rating?: { rating?: string; descriptors?: string[]; agency?: number };
  content_descriptorids?: number[];
  /** The cheapest way to buy it, in the country asked for. */
  best_purchase_option?: {
    /** As its store writes them: "$24.99". */
    formatted_final_price?: string;
    formatted_original_price?: string;
    discount_pct?: number;
    active_discounts?: { discount_description?: string; discount_end_date?: number }[];
    should_suppress_discount_pct?: boolean;
    hide_discount_pct_for_compliance?: boolean;
    price_cannot_be_displayed_as_discount?: boolean;
    /** It's a subscription, and this is what a month of it costs. */
    recurrence_info?: object;
  };
}

const STORE_API = "https://api.steampowered.com";
const CDN = "https://shared.akamai.steamstatic.com/store_item_assets/";

export class SteamStoreClient {
  private lastRequestAt = 0;
  private tagNames: Map<number, string> | null = null;

  constructor(
    private readonly options: {
      fetch?: Fetch;
      sleep?: (ms: number) => Promise<void>;
      /** Gap between requests to the same host family. */
      intervalMs?: number;
      /** How many times to ask before giving up, and how long to wait for each answer. */
      attempts?: number;
      timeoutMs?: number;
    } = {},
  ) {}

  private get fetch() {
    return this.options.fetch ?? fetch;
  }

  private sleep(ms: number) {
    return (this.options.sleep ?? ((t) => new Promise((r) => setTimeout(r, t))))(ms);
  }

  private async getJson<T>(url: string): Promise<T> {
    const { attempts = 4, timeoutMs = 15_000 } = this.options;
    for (let attempt = 0; ; attempt++) {
      const wait = this.lastRequestAt + (this.options.intervalMs ?? 400) - Date.now();
      if (wait > 0) await this.sleep(wait);
      this.lastRequestAt = Date.now();
      const response = await this.fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) return (await response.json()) as T;
      if (attempt + 1 >= attempts || (response.status !== 429 && response.status < 500)) {
        throw new Error(`Steam request failed (${response.status}): ${url.split("?")[0]}`);
      }
      await this.sleep(2000 * 2 ** attempt);
    }
  }

  /** Full details for up to 100 apps per call. `country` decides the age-rating agency (US → ESRB, GB → PEGI). */
  getItems(appids: number[], country: "US" | "GB" = "US"): Promise<SteamItem[]> {
    return this.items(appids, country, {
      include_basic_info: true,
      include_release: true,
      include_assets: true,
      include_tag_count: 20,
      include_platforms: true,
      include_reviews: true,
      include_ratings: true,
    });
  }

  /** The same with nothing but their names and releases. */
  getReleases(appids: number[]): Promise<SteamItem[]> {
    return this.items(appids, "US", { include_release: true });
  }

  /** With nothing but their names and what they cost in a country. */
  getPrices(appids: number[], country: string): Promise<SteamItem[]> {
    return this.items(appids, country, {});
  }

  private async items(
    appids: number[],
    country: string,
    request: Record<string, boolean | number>,
  ): Promise<SteamItem[]> {
    const out: SteamItem[] = [];
    for (let i = 0; i < appids.length; i += 100) {
      const input = {
        ids: appids.slice(i, i + 100).map((appid) => ({ appid })),
        context: { language: "english", country_code: country },
        data_request: request,
      };
      const url = `${STORE_API}/IStoreBrowseService/GetItems/v1?input_json=${encodeURIComponent(JSON.stringify(input))}`;
      const body = await this.getJson<{ response: { store_items?: SteamItem[] } }>(url);
      out.push(...(body.response.store_items ?? []).filter((it) => it.success === 1));
    }
    return out;
  }

  /** Tag id → English name, for the store's public tag vocabulary. */
  async getTagNames(): Promise<Map<number, string>> {
    if (!this.tagNames) {
      const list = await this.getJson<{ tagid: number; name: string }[]>(
        "https://store.steampowered.com/tagdata/populartags/english",
      );
      this.tagNames = new Map(list.map((t) => [t.tagid, t.name]));
    }
    return this.tagNames;
  }

  /** The 100 most played games right now. */
  async mostPlayed(): Promise<number[]> {
    const body = await this.getJson<{ response: { ranks?: { appid: number }[] } }>(
      `${STORE_API}/ISteamChartsService/GetMostPlayedGames/v1/`,
    );
    return (body.response.ranks ?? []).map((r) => r.appid);
  }

  /** Top sellers and new releases from the store front page, or its other rows ("specials"). */
  async featured(rows = ["top_sellers", "new_releases"]): Promise<number[]> {
    const body = await this.getJson<Record<string, { items?: { id: number }[] }>>(
      "https://store.steampowered.com/api/featuredcategories?cc=us&l=en",
    );
    return rows.flatMap((key) => (body[key]?.items ?? []).map((i) => i.id));
  }

  /**
   * SteamSpy: an independent catalogue of every Steam game, sorted by owners
   * (1,000 per page). Its "all" endpoint allows one request a minute.
   */
  async steamSpy(
    request: "top100forever" | "top100in2weeks" | { page: number },
  ): Promise<number[]> {
    const query =
      typeof request === "string" ? `request=${request}` : `request=all&page=${request.page}`;
    if (typeof request !== "string" && request.page > 0) await this.sleep(61_000);
    const body = await this.getJson<Record<string, { appid: number }>>(
      `https://steamspy.com/api.php?${query}`,
    );
    return Object.values(body).map((g) => g.appid);
  }
}

/** Full URL of a store asset (e.g. the 600×900 library cover). */
export function steamAssetUrl(item: SteamItem, file: string | undefined): string | null {
  const format = item.assets?.asset_url_format;
  // Steam returns a URL pattern with a literal "${FILENAME}" placeholder.
  return format && file ? CDN + format.replace("$" + "{FILENAME}", file) : null;
}
