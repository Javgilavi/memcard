import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// ---------------------------------------------------------------------------
// Accounts. The four tables below follow Better Auth's expected fields; the
// property names must stay as they are, column names are ours.
// ---------------------------------------------------------------------------

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    /** Display name. Better Auth calls it `name`. */
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    handle: text("handle").notNull(),
    bio: text("bio").notNull().default(""),
    role: text("role", { enum: ["member", "admin"] })
      .notNull()
      .default("member"),
    ...timestamps,
  },
  (t) => [uniqueIndex("users_handle_lower_idx").on(sql`lower(${t.handle})`)],
);

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [index("auth_sessions_user_idx").on(t.userId)],
);

export const authAccounts = pgTable(
  "auth_accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (t) => [
    index("auth_accounts_user_idx").on(t.userId),
    // A Steam account signs in one player.
    unique("auth_accounts_provider_account").on(t.providerId, t.accountId),
  ],
);

export const authVerifications = pgTable(
  "auth_verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index("auth_verifications_identifier_idx").on(t.identifier)],
);

// ---------------------------------------------------------------------------
// Sign-in for AI assistants: Better Auth's OAuth provider and JWT plugins (lib/auth.ts). An
// assistant registers itself as a client, a player approves it on the consent page, and the
// assistant gets tokens for memcard's MCP server. Generated with `better-auth generate`,
// then given memcard's names, time zones and references.
// ---------------------------------------------------------------------------

export const authJwks = pgTable("auth_jwks", {
  id: text("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  alg: text("alg"),
  crv: text("crv"),
});

export const oauthClients = pgTable(
  "oauth_clients",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id").notNull().unique(),
    clientSecret: text("client_secret"),
    clientDiscoveryId: text("client_discovery_id"),
    disabled: boolean("disabled").default(false),
    skipConsent: boolean("skip_consent"),
    enableEndSession: boolean("enable_end_session"),
    subjectType: text("subject_type"),
    scopes: text("scopes").array(),
    clientCredentialsScopes: text("client_credentials_scopes").array(),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
    name: text("name"),
    uri: text("uri"),
    icon: text("icon"),
    contacts: text("contacts").array(),
    tos: text("tos"),
    policy: text("policy"),
    softwareId: text("software_id"),
    softwareVersion: text("software_version"),
    softwareStatement: text("software_statement"),
    redirectUris: text("redirect_uris").array().notNull(),
    postLogoutRedirectUris: text("post_logout_redirect_uris").array(),
    backchannelLogoutUri: text("backchannel_logout_uri"),
    backchannelLogoutSessionRequired: boolean("backchannel_logout_session_required"),
    tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
    applicationType: text("application_type"),
    jwks: text("jwks"),
    jwksUri: text("jwks_uri"),
    grantTypes: text("grant_types").array(),
    responseTypes: text("response_types").array(),
    requirePKCE: boolean("require_pkce"),
    dpopBoundAccessTokens: boolean("dpop_bound_access_tokens").default(false),
    referenceId: text("reference_id"),
    metadata: jsonb("metadata"),
  },
  (t) => [index("oauth_clients_user_idx").on(t.userId)],
);

export const oauthResources = pgTable("oauth_resources", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes").array(),
  customClaims: jsonb("custom_claims"),
  dpopBoundAccessTokensRequired: boolean("dpop_bound_access_tokens_required").default(false),
  disabled: boolean("disabled").default(false),
  createdAt: timestamp("created_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
  policyVersion: integer("policy_version").default(1),
  metadata: jsonb("metadata"),
});

export const oauthClientResources = pgTable(
  "oauth_client_resources",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    resourceId: text("resource_id")
      .notNull()
      .references(() => oauthResources.identifier, { onDelete: "cascade" }),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }),
  },
  (t) => [
    index("oauth_client_resources_client_idx").on(t.clientId),
    index("oauth_client_resources_resource_idx").on(t.resourceId),
  ],
);

export const oauthRefreshTokens = pgTable(
  "oauth_refresh_tokens",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => authSessions.id, { onDelete: "set null" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }),
    revoked: timestamp("revoked", { withTimezone: true }),
    rotatedAt: timestamp("rotated_at", { withTimezone: true }),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: timestamp("rotation_replay_expires_at", { withTimezone: true }),
    authTime: timestamp("auth_time", { withTimezone: true }),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (t) => [
    index("oauth_refresh_tokens_client_idx").on(t.clientId),
    index("oauth_refresh_tokens_session_idx").on(t.sessionId),
    index("oauth_refresh_tokens_user_idx").on(t.userId),
    index("oauth_refresh_tokens_code_idx").on(t.authorizationCodeId),
  ],
);

export const oauthAccessTokens = pgTable(
  "oauth_access_tokens",
  {
    id: text("id").primaryKey(),
    token: text("token").unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => authSessions.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    refreshId: text("refresh_id").references(() => oauthRefreshTokens.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }),
    revoked: timestamp("revoked", { withTimezone: true }),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (t) => [
    index("oauth_access_tokens_client_idx").on(t.clientId),
    index("oauth_access_tokens_session_idx").on(t.sessionId),
    index("oauth_access_tokens_user_idx").on(t.userId),
    index("oauth_access_tokens_code_idx").on(t.authorizationCodeId),
    index("oauth_access_tokens_refresh_idx").on(t.refreshId),
  ],
);

export const oauthConsents = pgTable(
  "oauth_consents",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    scopes: text("scopes").array().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (t) => [
    index("oauth_consents_client_idx").on(t.clientId),
    index("oauth_consents_user_idx").on(t.userId),
  ],
);

export const oauthClientAssertions = pgTable("oauth_client_assertions", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// ---------------------------------------------------------------------------
// Catalogue. Mirrored from a provider (IGDB); our own ids are used everywhere.
// ---------------------------------------------------------------------------

export const gameKind = pgEnum("game_kind", [
  "main",
  "dlc",
  "expansion",
  "remake",
  "remaster",
  "port",
  "bundle",
  "other",
]);

export const games = pgTable(
  "games",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    coverUrl: text("cover_url"),
    /**
     * When only the year is known: 1 January, as Wikidata says it, or 31 December if a store says
     * the game is still to come (`onlyYear` in core/release-dates.ts).
     */
    firstReleasedOn: date("first_released_on"),
    kind: gameKind("kind").notNull().default("main"),
    parentGameId: uuid("parent_game_id"),
    /** The genre that best describes the game; decides its card colour. */
    primaryGenreId: uuid("primary_genre_id").references(() => genres.id, { onDelete: "set null" }),
    /** Provider popularity signal, used only to order search and browse results. */
    popularity: real("popularity").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("games_title_trgm_idx").using("gin", sql`lower(${t.title}) gin_trgm_ops`),
    // Search, on the folded title (memcard_search_text(), migration 0018): "pokemon" finds
    // Pokémon, "zelda breath" finds "Zelda: Breath of the Wild". An index on the expression,
    // not a stored column: adding a column would rewrite the whole games table.
    index("games_search_trgm_idx").using("gin", sql`memcard_search_text(${t.title}) gin_trgm_ops`),
    // Exact title matching for imports: memcard_title_key() (migration 0013) folds case,
    // ™/®/©, curly quotes and dashes, and spaces, the same way for the catalogue and a file.
    index("games_title_key_idx").on(sql`memcard_title_key(${t.title})`),
    index("games_popularity_idx").on(t.popularity),
    // The newest games and those to come, among those lists show (`presentable` in core/games.ts,
    // word for word: otherwise the database can't tell that this index has them all).
    index("games_released_idx")
      .on(t.firstReleasedOn.desc().nullsLast())
      .where(sql`(${t.coverUrl} is not null or ${t.popularity} >= 36)`),
    index("games_parent_idx").on(t.parentGameId),
  ],
);

/** Maps our game id to each provider's id, so switching providers keeps user data and URLs. */
export const gameExternalIds = pgTable(
  "game_external_ids",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    externalId: text("external_id").notNull(),
    /** Provider id of the parent game, kept until the parent is imported and linked. */
    parentExternalId: text("parent_external_id"),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.externalId] }),
    index("game_external_ids_game_idx").on(t.gameId),
  ],
);

export const platforms = pgTable("platforms", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  abbreviation: text("abbreviation"),
});

export const genres = pgTable("genres", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
});

export const companies = pgTable("companies", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
});

export const gamePlatforms = pgTable(
  "game_platforms",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    platformId: uuid("platform_id")
      .notNull()
      .references(() => platforms.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.platformId] })],
);

export const gameGenres = pgTable(
  "game_genres",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    genreId: uuid("genre_id")
      .notNull()
      .references(() => genres.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.genreId] }),
    // "Games in this genre" (similar games, genre filters) at full-catalogue size.
    index("game_genres_genre_idx").on(t.genreId, t.gameId),
  ],
);

export const storeKind = pgEnum("store_kind", [
  "steam",
  "epic",
  "gog",
  "playstation",
  "xbox",
  "nintendo",
  "itch",
  "official",
]);

/** Exact store pages for a game (e.g. its Steam page). Search links are derived in core, not stored. */
export const gameLinks = pgTable(
  "game_links",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    kind: storeKind("kind").notNull(),
    url: text("url").notNull(),
    /** When the catalogue last asked the store what it knows about the game (catalogue/enrich.ts). */
    askedAt: timestamp("asked_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.kind] })],
);

/** How a label groups on the game page and in filters. */
export const tagCategory = pgEnum("tag_category", [
  "perspective",
  "players",
  "style",
  "setting",
  "look",
  "content",
  "rating",
  "award",
]);

/** Labels beyond genre: perspective, player modes, style, setting, age rating, awards… */
export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    category: tagCategory("category").notNull(),
  },
  (t) => [index("tags_category_idx").on(t.category)],
);

export const gameTags = pgTable(
  "game_tags",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.tagId] }), index("game_tags_tag_idx").on(t.tagId)],
);

export const companyRole = pgEnum("company_role", ["developer", "publisher"]);

export const gameCompanies = pgTable(
  "game_companies",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    role: companyRole("role").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.companyId, t.role] }),
    // A studio's games.
    index("game_companies_company_idx").on(t.companyId, t.gameId),
  ],
);

/** Games that belong together, "The Legend of Zelda" say. */
export const series = pgTable("series", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
});

export const gameSeries = pgTable(
  "game_series",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    seriesId: uuid("series_id")
      .notNull()
      .references(() => series.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.seriesId] }),
    // A series' games.
    index("game_series_series_idx").on(t.seriesId, t.gameId),
  ],
);

/** Aggregates recomputed from saves; never counted per page view. */
export const gameStats = pgTable("game_stats", {
  gameId: uuid("game_id")
    .primaryKey()
    .references(() => games.id, { onDelete: "cascade" }),
  ratingCount: integer("rating_count").notNull().default(0),
  /** Average rating on the 1–10 scale (half blocks). */
  ratingAvg: real("rating_avg"),
  /** Ten buckets: index 0 = half a block, index 9 = five blocks. */
  histogram: integer("histogram").array().notNull().default(sql`'{0,0,0,0,0,0,0,0,0,0}'`),
  saveCount: integer("save_count").notNull().default(0),
  reviewCount: integer("review_count").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------

export const libraryStatus = pgEnum("library_status", [
  "playing",
  "finished",
  "paused",
  "dropped",
  "queued",
  "wishlist",
]);

/** A user's current relationship with a game. One row per user per game. */
export const libraryEntries = pgTable(
  "library_entries",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    status: libraryStatus("status").notNull(),
    /** Brought from their Steam wishlist. Null when the player chose the status themselves. */
    syncedFrom: text("synced_from", { enum: ["steam"] }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.gameId] }),
    index("library_entries_user_status_idx").on(t.userId, t.status, t.updatedAt),
  ],
);

/** One playthrough of a game by a user. */
export const saves = pgTable(
  "saves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    platformId: uuid("platform_id").references(() => platforms.id, { onDelete: "set null" }),
    startedOn: date("started_on"),
    finishedOn: date("finished_on"),
    /** 1–10, where 1 is half a block and 10 is five blocks. */
    rating: smallint("rating"),
    isReplay: boolean("is_replay").notNull().default(false),
    /**
     * Set when the save came from an import (a CSV from another tracker), not
     * logged here: it then stays out of followers' feeds and of the year it
     * was imported in, since that's not when it was played.
     */
    importedAt: timestamp("imported_at", { withTimezone: true }),
    /**
     * The connected account whose sync made this save. Only those go when the player disconnects
     * it and asks to remove what it brought in: never one they or a file added.
     */
    syncedFrom: text("synced_from").$type<"steam" | "riot">(),
    ...timestamps,
  },
  (t) => [
    index("saves_user_created_idx").on(t.userId, t.createdAt),
    index("saves_game_idx").on(t.gameId),
    /** "Popular this week" filters every save by when it was logged. */
    index("saves_created_idx").on(t.createdAt),
    check("saves_rating_range", sql`${t.rating} between 1 and 10`),
  ],
);

/**
 * Who a player says they played a save with. The save says so on its page, and whoever is named can
 * take their name off for good.
 */
export const playedWith = pgTable(
  "played_with",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    saveId: uuid("save_id")
      .notNull()
      .references(() => saves.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** When they took their name off: it isn't shown, and can't be put back on this save. */
    declinedAt: timestamp("declined_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("played_with_once").on(t.saveId, t.userId),
    index("played_with_user_idx").on(t.userId, t.createdAt),
  ],
);

/** A dated diary entry inside a save. */
export const playSessions = pgTable(
  "play_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    saveId: uuid("save_id")
      .notNull()
      .references(() => saves.id, { onDelete: "cascade" }),
    playedOn: date("played_on").notNull(),
    minutes: integer("minutes"),
    /**
     * When it was played, for sessions that the play timer or a connected account recorded: the
     * latter are worked out from how often we look, so roughly right. Only its player ever sees
     * these (the day and minutes are public).
     */
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    note: text("note").notNull().default(""),
    /** Where the session came from: typed by the user, or imported from a connected account. */
    source: text("source", { enum: ["manual", "steam", "riot"] })
      .notNull()
      .default("manual"),
    /** Stable id for imported sessions (e.g. "steam:2026-10-01") so re-syncs update instead of duplicating. */
    externalKey: text("external_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("play_sessions_save_idx").on(t.saveId, t.playedOn),
    uniqueIndex("play_sessions_external_idx").on(t.saveId, t.externalKey),
    check("play_sessions_minutes_range", sql`${t.minutes} between 1 and 1440`),
  ],
);

/**
 * What a player is playing right now, on a clock they start and stop (core/play-timer.ts). One each:
 * without a game while nothing runs, so that it remembers whether they want it seen.
 */
export const playTimers = pgTable("play_timers", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  gameId: uuid("game_id").references(() => games.id, { onDelete: "set null" }),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  /** Whether the people they follow see what they're playing while it runs. */
  shared: boolean("shared").notNull().default(true),
});

export const reviews = pgTable(
  "reviews",
  {
    saveId: uuid("save_id")
      .primaryKey()
      .references(() => saves.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    hasSpoilers: boolean("has_spoilers").notNull().default(false),
    /** Hidden by a moderator after a report: gone from every page, feed and count but its author's export. */
    isHidden: boolean("is_hidden").notNull().default(false),
    ...timestamps,
  },
  // The front page lists the newest reviews.
  (t) => [index("reviews_created_idx").on(t.createdAt)],
);

/** The four games pinned to the top of a profile. */
export const profileSlots = pgTable(
  "profile_slots",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.position] }),
    unique("profile_slots_user_game_unique").on(t.userId, t.gameId),
    check("profile_slots_position_range", sql`${t.position} between 1 and 4`),
  ],
);

/** Games a player said aren't for them: they're never suggested to them again. */
export const hiddenSuggestions = pgTable(
  "hidden_suggestions",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.gameId] })],
);

/** One user following another. Following is public and needs no approval (private accounts come later). */
export const follows = pgTable(
  "follows",
  {
    followerId: text("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    followedId: text("followed_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.followerId, t.followedId] }),
    index("follows_followed_idx").on(t.followedId),
    check("follows_not_self", sql`${t.followerId} <> ${t.followedId}`),
  ],
);

/** A like on a written review. One per person per review; a review's author can't like their own. */
export const reviewLikes = pgTable(
  "review_likes",
  {
    saveId: uuid("save_id")
      .notNull()
      .references(() => reviews.saveId, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.saveId, t.userId] }),
    index("review_likes_user_idx").on(t.userId),
  ],
);

/** A like on a shelf, on the same terms as on a review. */
export const listLikes = pgTable(
  "list_likes",
  {
    listId: uuid("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.listId, t.userId] }), index("list_likes_user_idx").on(t.userId)],
);

/**
 * A comment under a written review or a shelf: exactly one of `saveId` and
 * `listId` is set. Moderators can hide one that was reported. (The table is
 * named after what it held first.)
 */
export const reviewComments = pgTable(
  "review_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    saveId: uuid("save_id").references(() => reviews.saveId, { onDelete: "cascade" }),
    listId: uuid("list_id").references(() => lists.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    hasSpoilers: boolean("has_spoilers").notNull().default(false),
    isHidden: boolean("is_hidden").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("review_comments_save_idx").on(t.saveId, t.createdAt),
    index("review_comments_list_idx").on(t.listId, t.createdAt),
    index("review_comments_author_idx").on(t.authorId, t.createdAt),
    check("review_comments_one_subject", sql`num_nonnulls(${t.saveId}, ${t.listId}) = 1`),
  ],
);

/**
 * Someone did something that concerns a player: liked or commented on their
 * review or shelf, answered where they commented, or followed them.
 * Community replies have their own table and are merged in when the inbox is read.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Whoever did it. Nobody did for what happens by itself: a game coming out, a year or a month ending. */
    actorId: text("actor_id").references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", {
      enum: [
        "review_like",
        "follow",
        "review_comment",
        "comment_reply",
        "shelf_like",
        "shelf_comment",
        "shelf_comment_reply",
        "steam_friend",
        "recommendation",
        "recommendation_played",
        "played_with",
        "release",
        "sale",
        "year",
        "month",
        "badge",
      ],
    }).notNull(),
    /** The review or shelf: removing it takes its notifications with it. */
    saveId: uuid("save_id").references(() => reviews.saveId, { onDelete: "cascade" }),
    listId: uuid("list_id").references(() => lists.id, { onDelete: "cascade" }),
    /** The comment, for comment notifications: deleting it takes them back. */
    commentId: uuid("comment_id").references(() => reviewComments.id, { onDelete: "cascade" }),
    recommendationId: uuid("recommendation_id").references(() => recommendations.id, {
      onDelete: "cascade",
    }),
    /** The save they were named in: taking the name off, or deleting the save, takes it back. */
    playedWithId: uuid("played_with_id").references(() => playedWith.id, { onDelete: "cascade" }),
    /** The game that came out or is on sale. What the others are about says their game. */
    gameId: uuid("game_id").references(() => games.id, { onDelete: "cascade" }),
    /** The badge they earned (core/badges.ts). Its row stays, so they hear of each one once. */
    badge: text("badge"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("notifications_user_idx").on(t.userId, t.readAt, t.createdAt),
    // For deletes cascading from a user, a review, a shelf or a game.
    index("notifications_actor_idx").on(t.actorId),
    index("notifications_save_idx").on(t.saveId),
    index("notifications_list_idx").on(t.listId),
    index("notifications_comment_idx").on(t.commentId),
    index("notifications_recommendation_idx").on(t.recommendationId),
    index("notifications_played_with_idx").on(t.playedWithId),
    index("notifications_game_idx").on(t.gameId),
    // Liking, unliking and liking again (or following twice) never stacks up notifications.
    unique("notifications_once")
      .on(
        t.userId,
        t.actorId,
        t.kind,
        t.saveId,
        t.listId,
        t.commentId,
        t.recommendationId,
        t.gameId,
        t.playedWithId,
        t.badge,
      )
      .nullsNotDistinct(),
  ],
);

/** Players who hear about the games on their wishlist that are cheaper on Steam (core/sales.ts). */
export const saleAlerts = pgTable("sale_alerts", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Whose prices they see: two letters, like "ES". The player says which. */
  country: text("country").notNull(),
  /** When Steam was last asked about their wishlist. */
  checkedAt: timestamp("checked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Games on sale on Steam, in the countries of the players who wish for them. */
export const gameSales = pgTable(
  "game_sales",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    country: text("country").notNull(),
    /** Now and usually, the way Steam writes it there: "6,24€". */
    price: text("price").notNull(),
    fullPrice: text("full_price").notNull(),
    /** In percent, when it's one Steam shows. */
    discount: smallint("discount"),
    until: timestamp("until", { withTimezone: true }),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.country] })],
);

/** A player's own list of games: "Best roguelikes", "Played with my kids". Public, like the diary. */
export const lists = pgTable(
  "lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    /** Ranked lists show their order as numbers (1, 2, 3…); others are just a collection. */
    ranked: boolean("ranked").notNull().default(false),
    /** Its owner keeps it to themselves. */
    isPrivate: boolean("is_private").notNull().default(false),
    /** Hidden by a moderator after a report: only its owner still sees it, marked as hidden. */
    isHidden: boolean("is_hidden").notNull().default(false),
    ...timestamps,
  },
  (t) => [index("lists_user_updated_idx").on(t.userId, t.updatedAt)],
);

/** A game on a list, in order. Positions run 1…n without gaps. */
export const listItems = pgTable(
  "list_items",
  {
    listId: uuid("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.listId, t.gameId] }),
    index("list_items_list_position_idx").on(t.listId, t.position),
    index("list_items_game_idx").on(t.gameId),
  ],
);

// ---------------------------------------------------------------------------
// Community. Threads belong to catalogue games, independently of saves.
// ---------------------------------------------------------------------------

export const communityKind = pgEnum("community_kind", ["debate", "question", "guide", "discovery"]);
export const communityTopic = pgEnum("community_topic", [
  "general",
  "lore",
  "tips",
  "easter_egg",
  "builds",
  "achievements",
]);
export const communityReportReason = pgEnum("community_report_reason", [
  "spam",
  "harassment",
  "spoiler",
  "illegal",
  "other",
]);
/** What the reporter adds, for moderators. For something illegal: why it is. */
const reportDetails = text("details").notNull().default("");

export const communityThreads = pgTable(
  "community_threads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: communityKind("kind").notNull(),
    topic: communityTopic("topic").notNull().default("general"),
    title: text("title").notNull(),
    body: text("body").notNull(),
    hasSpoilers: boolean("has_spoilers").notNull().default(false),
    isLocked: boolean("is_locked").notNull().default(false),
    isHidden: boolean("is_hidden").notNull().default(false),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    index("community_threads_game_activity_idx").on(t.gameId, t.isHidden, t.lastActivityAt),
    index("community_threads_activity_idx").on(t.isHidden, t.lastActivityAt),
    index("community_threads_author_idx").on(t.authorId, t.createdAt),
    check("community_threads_title_length", sql`char_length(${t.title}) between 8 and 140`),
    check("community_threads_body_length", sql`char_length(${t.body}) between 20 and 20000`),
  ],
);

export const communityReplies = pgTable(
  "community_replies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => communityThreads.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    hasSpoilers: boolean("has_spoilers").notNull().default(false),
    isAccepted: boolean("is_accepted").notNull().default(false),
    isHidden: boolean("is_hidden").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("community_replies_thread_created_idx").on(t.threadId, t.createdAt),
    index("community_replies_author_idx").on(t.authorId, t.createdAt),
    uniqueIndex("community_replies_one_accepted_idx").on(t.threadId).where(sql`${t.isAccepted}`),
    check("community_replies_body_length", sql`char_length(${t.body}) between 2 and 10000`),
  ],
);

export const communityThreadFollows = pgTable(
  "community_thread_follows",
  {
    threadId: uuid("thread_id")
      .notNull()
      .references(() => communityThreads.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.threadId, t.userId] }),
    index("community_follows_user_idx").on(t.userId),
  ],
);

export const communityBookmarks = pgTable(
  "community_bookmarks",
  {
    threadId: uuid("thread_id")
      .notNull()
      .references(() => communityThreads.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.threadId, t.userId] }),
    index("community_bookmarks_user_idx").on(t.userId),
  ],
);

export const communityHelpful = pgTable(
  "community_helpful",
  {
    threadId: uuid("thread_id")
      .notNull()
      .references(() => communityThreads.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.threadId, t.userId] }),
    index("community_helpful_user_idx").on(t.userId),
  ],
);

export const communityNotifications = pgTable(
  "community_notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorId: text("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => communityThreads.id, { onDelete: "cascade" }),
    replyId: uuid("reply_id").references(() => communityReplies.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["reply", "accepted"] }).notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("community_notifications_user_idx").on(t.userId, t.readAt, t.createdAt),
    unique("community_notification_once").on(t.userId, t.replyId, t.kind),
  ],
);

export const communityReports = pgTable(
  "community_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => communityThreads.id, { onDelete: "cascade" }),
    replyId: uuid("reply_id").references(() => communityReplies.id, { onDelete: "cascade" }),
    reason: communityReportReason("reason").notNull(),
    details: reportDetails,
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("community_reports_open_idx").on(t.resolvedAt, t.createdAt),
    index("community_reports_thread_idx").on(t.threadId),
  ],
);

/** A report of a comment, for moderators (the same reasons as community reports). */
export const reviewCommentReports = pgTable(
  "review_comment_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id")
      .notNull()
      .references(() => reviewComments.id, { onDelete: "cascade" }),
    reason: communityReportReason("reason").notNull(),
    details: reportDetails,
    /** The comment as it read when reported, in case it's edited before a moderator looks. */
    reportedBody: text("reported_body").notNull().default(""),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("review_comment_reports_open_idx").on(t.resolvedAt, t.createdAt),
    index("review_comment_reports_comment_idx").on(t.commentId),
    index("review_comment_reports_reporter_idx").on(t.reporterId),
  ],
);

export const contentReportKind = pgEnum("content_report_kind", ["review", "shelf", "profile"]);

/**
 * A report of a review, a shelf or a profile, for moderators (the same reasons
 * as community reports). Exactly one target is set, matching `kind`; one open
 * report per person per target.
 */
export const contentReports = pgTable(
  "content_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: contentReportKind("kind").notNull(),
    saveId: uuid("save_id").references(() => reviews.saveId, { onDelete: "cascade" }),
    listId: uuid("list_id").references(() => lists.id, { onDelete: "cascade" }),
    profileId: text("profile_id").references(() => users.id, { onDelete: "cascade" }),
    reason: communityReportReason("reason").notNull(),
    details: reportDetails,
    /** The reported text as it read when reported, in case it's edited before a moderator looks. */
    snapshot: jsonb("snapshot").$type<Record<string, string | null>>().notNull().default({}),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("content_reports_open_idx").on(t.resolvedAt, t.createdAt),
    index("content_reports_reporter_idx").on(t.reporterId),
    index("content_reports_save_idx").on(t.saveId),
    index("content_reports_list_idx").on(t.listId),
    index("content_reports_profile_idx").on(t.profileId),
    uniqueIndex("content_reports_open_save_once")
      .on(t.reporterId, t.saveId)
      .where(sql`${t.resolvedAt} is null and ${t.saveId} is not null`),
    uniqueIndex("content_reports_open_list_once")
      .on(t.reporterId, t.listId)
      .where(sql`${t.resolvedAt} is null and ${t.listId} is not null`),
    uniqueIndex("content_reports_open_profile_once")
      .on(t.reporterId, t.profileId)
      .where(sql`${t.resolvedAt} is null and ${t.profileId} is not null`),
    check(
      "content_reports_one_target",
      sql`(${t.kind} = 'review' and ${t.saveId} is not null and ${t.listId} is null and ${t.profileId} is null)
        or (${t.kind} = 'shelf' and ${t.listId} is not null and ${t.saveId} is null and ${t.profileId} is null)
        or (${t.kind} = 'profile' and ${t.profileId} is not null and ${t.saveId} is null and ${t.listId} is null)`,
    ),
  ],
);

/**
 * One player blocking another. Private: never shown to the blocked person.
 * Either direction stops follows, likes, comments and replies between them.
 */
export const userBlocks = pgTable(
  "user_blocks",
  {
    blockerId: text("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.blockerId, t.blockedId] }),
    index("user_blocks_blocked_idx").on(t.blockedId),
    check("user_blocks_not_self", sql`${t.blockerId} <> ${t.blockedId}`),
  ],
);

/**
 * What moderators decided about a player, and why (the EU Digital Services Act's statement of
 * reasons): they hid something of theirs, or suspended the account. Shown in the player's inbox,
 * where they can ask once for another look; the answer lands in the same row. The title is copied,
 * since the thing itself is hidden or reset.
 */
export const moderationNotices = pgTable(
  "moderation_notices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subject: text("subject", {
      enum: [
        "review",
        "shelf",
        "profile",
        "comment",
        "shelf_comment",
        "thread",
        "reply",
        "account",
      ],
    }).notNull(),
    /**
     * What it's about: the review's save, the shelf, comment, thread, reply or suspension. Null for
     * a profile (the player says which) and on notices from before appeals.
     */
    targetId: uuid("target_id"),
    reason: communityReportReason("reason").notNull(),
    /** What moderators want the player to know, in their own words. A suspension has its own. */
    note: text("note").notNull().default(""),
    /** What it was about: the game, the shelf's or thread's title; null for a spoiler title. */
    title: text("title"),
    /** Where the writer can see it, if it still has a page. */
    path: text("path"),
    /** A reset profile's name and bio, to give back if the decision was wrong. */
    removed: jsonb("removed").$type<{ name: string; bio: string }>(),
    /** Who decided. Never shown to the player. */
    moderatorId: text("moderator_id").references(() => users.id, { onDelete: "set null" }),
    /** The player's side, when they ask for another look. Once per decision. */
    appeal: text("appeal"),
    appealedAt: timestamp("appealed_at", { withTimezone: true }),
    /** What moderators answered (the text is optional), and who. */
    answer: text("answer"),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    answeredBy: text("answered_by").references(() => users.id, { onDelete: "set null" }),
    /** Moderators took the decision back, after an appeal or by themselves. */
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("moderation_notices_user_idx").on(t.userId, t.readAt, t.createdAt),
    index("moderation_notices_appeals_idx")
      .on(t.appealedAt)
      .where(sql`${t.appealedAt} is not null and ${t.answeredAt} is null`),
  ],
);

/**
 * What moderators decided about something a player reported, for that player (the EU Digital
 * Services Act asks for it too). Apart from `moderation_notices`, which are about the player they
 * go to. What it was about is copied: a report goes when the thing it's about is deleted.
 */
export const reportAnswers = pgTable(
  "report_answers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Who wrote it. Its title may be theirs, so the answer goes with their account. */
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subject: text("subject", {
      enum: ["review", "shelf", "profile", "comment", "shelf_comment", "thread", "reply"],
    }).notNull(),
    /** The game, the shelf's or thread's title, the profile's handle; null for a spoiler title. */
    title: text("title"),
    /** Where it is, for them to look at when it wasn't hidden. */
    path: text("path").notNull(),
    /** "restored": moderators hid it, then took that back. */
    outcome: text("outcome", { enum: ["hidden", "locked", "kept", "restored"] }).notNull(),
    /** The decision that hid it, to say so if it's taken back. */
    noticeId: uuid("notice_id").references(() => moderationNotices.id, { onDelete: "set null" }),
    readAt: timestamp("read_at", { withTimezone: true }),
    /** When it last had news: the decision, or it being taken back. */
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("report_answers_user_idx").on(t.userId, t.readAt, t.createdAt),
    index("report_answers_author_idx").on(t.authorId),
    index("report_answers_notice_idx").on(t.noticeId),
  ],
);

/**
 * Accounts moderators suspended, for a while or until they lift it. A suspended player keeps their
 * diary but can't write in public, like or follow (core/suspensions.ts). Rows stay as the history
 * of an account that keeps breaking the rules.
 */
export const userSuspensions = pgTable(
  "user_suspensions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    moderatorId: text("moderator_id").references(() => users.id, { onDelete: "set null" }),
    reason: communityReportReason("reason").notNull(),
    /** What moderators want the player to know, in their own words. */
    note: text("note").notNull().default(""),
    /** When it runs out by itself; null: it lasts until a moderator lifts it. */
    until: timestamp("until", { withTimezone: true }),
    /** When a moderator lifted it, or replaced it with another. */
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("user_suspensions_user_idx").on(t.userId, t.createdAt),
    // One at a time.
    uniqueIndex("user_suspensions_open_once").on(t.userId).where(sql`${t.endedAt} is null`),
  ],
);

// Daily puzzles are published once per UTC date. The answer never leaves the server
// until a player has finished. "audio" is reserved for a future licensed source.
export const dailyChallenges = pgTable("daily_challenges", {
  day: date("day").primaryKey(),
  kind: text("kind", { enum: ["wordle", "clues", "cover", "audio"] }).notNull(),
  answer: text("answer").notNull(),
  aliases: text("aliases").array().notNull().default(sql`ARRAY[]::text[]`),
  clues: jsonb("clues").$type<string[]>().notNull().default([]),
  subject: text("subject", { enum: ["word", "game", "character"] }).notNull(),
  gameId: uuid("game_id").references(() => games.id, { onDelete: "set null" }),
  coverUrl: text("cover_url"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dailyProgress = pgTable(
  "daily_progress",
  {
    day: date("day")
      .notNull()
      .references(() => dailyChallenges.day),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    guesses: text("guesses").array().notNull().default(sql`ARRAY[]::text[]`),
    points: integer("points").notNull().default(0),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.day, t.userId] }),
    index("daily_progress_user_day_idx").on(t.userId, t.day),
    index("daily_progress_day_points_idx").on(t.day, t.points),
    check("daily_progress_points_range", sql`${t.points} between 0 and 60`),
    check("daily_progress_guesses_limit", sql`cardinality(${t.guesses}) <= 6`),
  ],
);

/** Players who asked to be reminded of the daily puzzle, in the evening where they live. */
export const dailyReminders = pgTable("daily_reminders", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Like "Europe/Madrid", as their browser says. */
  timeZone: text("time_zone").notNull(),
  /** The last time they were. */
  remindedAt: timestamp("reminded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Connected accounts (Steam, Riot) and what we've imported from them
// ---------------------------------------------------------------------------

export const accountProvider = pgEnum("account_provider", ["steam", "riot"]);

export const connectedAccounts = pgTable(
  "connected_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: accountProvider("provider").notNull(),
    /** SteamID64 or Riot PUUID. */
    externalId: text("external_id").notNull(),
    displayName: text("display_name").notNull(),
    avatarUrl: text("avatar_url"),
    /** Riot regional routing (americas, europe, asia, sea). */
    region: text("region"),
    /** The user's own Steam Web API key, encrypted (lets us read a private library). */
    encryptedApiKey: text("encrypted_api_key"),
    status: text("status", { enum: ["ok", "private", "error"] })
      .notNull()
      .default("ok"),
    lastError: text("last_error"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    /** When we last read playtimes: anything played since then is new. */
    playtimeSyncedAt: timestamp("playtime_synced_at", { withTimezone: true }),
    /** The player's time zone (from their browser), so a late night counts on the right day. */
    timeZone: text("time_zone"),
    /** Since when their Steam friends can find them here: when they looked for theirs. Null: they can't. */
    findableSince: timestamp("findable_since", { withTimezone: true }),
    /**
     * Their Steam wishlist is brought here, and has been up to what they added to it at this time
     * (by Steam's clock). Null: they haven't asked for it.
     */
    wishlistUntil: timestamp("wishlist_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("connected_accounts_user_provider").on(t.userId, t.provider),
    unique("connected_accounts_provider_external").on(t.provider, t.externalId),
  ],
);

/** Last known total playtime per game, so each sync can record only what's new. */
export const playtimeSnapshots = pgTable(
  "playtime_snapshots",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: accountProvider("provider").notNull(),
    externalGameId: text("external_game_id").notNull(),
    gameId: uuid("game_id").references(() => games.id, { onDelete: "set null" }),
    minutesTotal: integer("minutes_total").notNull(),
    lastPlayedAt: timestamp("last_played_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.provider, t.externalGameId] })],
);

// ---------------------------------------------------------------------------
// Uploaded files (avatars) when the host has no lasting disk, such as Vercel.

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/** Files kept in the database by the media store. Keys match `/media/<key>` URLs. */
export const mediaFiles = pgTable("media_files", {
  key: text("key").primaryKey(),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Things removed from the catalogue on purpose (software, adult-only), so the
 * next import doesn't bring them back. Keyed by source id: "wikidata"/"Q123",
 * "steam"/"431960" (a Steam app id, matched against store links too).
 */
export const catalogueExclusions = pgTable(
  "catalogue_exclusions",
  {
    provider: text("provider").notNull(),
    externalId: text("external_id").notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.externalId] })],
);

// ---------------------------------------------------------------------------
// Emails sent on a schedule. The weekly digest is opt-in: no row (or `weekly` false) means none.

export const emailDigests = pgTable(
  "email_digests",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    weekly: boolean("weekly").notNull().default(false),
    /** When this week's digest was claimed (sent or skipped for having nothing to say): once a week. */
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    /** When one was last sent, for the daily cap. */
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** When a moderator was last emailed that reports or appeals wait for them. */
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("email_digests_due_idx").on(t.weekly, t.checkedAt),
    index("email_digests_sent_idx").on(t.sentAt),
  ],
);

// ---------------------------------------------------------------------------
// Notifications on players' phones and computers with memcard closed (web push). Opt-in.

/** The browsers where players get them (core/push.ts), one row each. */
export const pushDevices = pgTable(
  "push_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Where its maker (Google, Apple, Mozilla, Microsoft) takes messages for it, and only it. */
    endpoint: text("endpoint").notNull().unique(),
    /** Its public key and secret, in base64url: only this browser opens what we seal with them. */
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    /** Like "Chrome on Android", for the player to tell them apart. */
    name: text("name").notNull(),
    /** How recent the last thing it was told is. */
    newsAt: timestamp("news_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("push_devices_user_idx").on(t.userId, t.createdAt)],
);

/**
 * The channel of a Discord server where a player wants what they finish and review posted, through
 * a webhook they made there. Whoever has its address can post, so it's sealed with our secret.
 */
export const discordChannels = pgTable("discord_channels", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  sealedAddress: text("sealed_address").notNull(),
  /** What the webhook is called in Discord, for the player to know which one it is. */
  name: text("name").notNull(),
  /** When Discord said it isn't there any more: nothing is sent since. */
  goneAt: timestamp("gone_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Pairs of keys the server made for itself, the private one sealed with its secret. */
export const serverKeys = pgTable("server_keys", {
  name: text("name").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** How many games a player wants to finish in a year. core/goals.ts counts the ones they have. */
export const yearGoals = pgTable(
  "year_goals",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    year: smallint("year").notNull(),
    target: smallint("target").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.year] }),
    check("year_goals_target_positive", sql`${t.target} > 0`),
  ],
);

/**
 * A game one player recommended to another, who follows them. The reason is one of ours and never
 * their own words: nothing to moderate, and no way to write to people who don't expect it.
 */
export const recommendations = pgTable(
  "recommendations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromId: text("from_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toId: text("to_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    reason: text("reason", {
      enum: ["love", "together", "story", "short", "relaxing", "talk"],
    }).notNull(),
    /** When they were found to have played it since, and the one who recommended it heard. */
    playedAt: timestamp("played_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // A game goes to the same player once.
    unique("recommendations_once").on(t.toId, t.gameId, t.fromId),
    index("recommendations_from_idx").on(t.fromId, t.createdAt),
    // For deletes cascading from a game.
    index("recommendations_game_idx").on(t.gameId),
  ],
);
