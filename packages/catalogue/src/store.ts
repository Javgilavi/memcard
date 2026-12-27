import type { Db, DbOrTx } from "@memcard/db";
import {
  catalogueExclusions,
  companies,
  gameCompanies,
  gameExternalIds,
  gameGenres,
  gameLinks,
  gamePlatforms,
  games,
  gameTags,
  genres,
  platforms,
  tags,
} from "@memcard/db/schema";
import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { OWN_LABELS } from "./own-labels.ts";
import type { CatalogueGame, GameProvider, NamedRef, TagRef } from "./types.ts";

/** Upserts reference rows by slug and returns slug → id. */
export async function upsertRefs(
  tx: DbOrTx,
  table: typeof platforms | typeof genres | typeof companies,
  refs: (NamedRef & { abbreviation?: string | null })[],
) {
  const unique = [...new Map(refs.map((r) => [r.slug, r])).values()];
  if (unique.length === 0) return new Map<string, string>();
  // Rewrite a row only when its name changed: an unchanged upsert still leaves a dead copy
  // behind, and imports repeat every name on every page.
  await tx
    .insert(table)
    .values(unique)
    .onConflictDoUpdate({
      target: table.slug,
      set: { name: sql`excluded.name` },
      setWhere: sql`${table.name} is distinct from excluded.name`,
    });
  const rows = await tx
    .select({ id: table.id, slug: table.slug })
    .from(table)
    .where(
      inArray(
        table.slug,
        unique.map((r) => r.slug),
      ),
    );
  return new Map(rows.map((r) => [r.slug, r.id]));
}

/**
 * Which source wins when several describe the same game: the hand-curated
 * seed, then IGDB, then Steam (art, tags, ratings), then Wikidata (complete
 * but bare: no art or summaries). Unknown providers rank last.
 */
const TRUST = ["seed", "igdb", "steam", "wikidata"];
function trustRank(provider: string) {
  const i = TRUST.indexOf(provider);
  return i === -1 ? TRUST.length : i;
}

/**
 * Sources that know every kind of label. The others know some: Wikidata a few genres, IGDB no
 * looks or age ratings. What those leave out says nothing about the game.
 */
const KNOWS_ALL_LABELS = new Set(["seed", "steam"]);

/** Upserts labels by slug (keeping name and category current) and returns slug → id. */
export async function upsertTags(tx: DbOrTx, refs: TagRef[]) {
  const unique = [...new Map(refs.map((r) => [r.slug, r])).values()];
  if (unique.length === 0) return new Map<string, string>();
  await tx
    .insert(tags)
    .values(unique)
    .onConflictDoUpdate({
      target: tags.slug,
      set: { name: sql`excluded.name`, category: sql`excluded.category` },
      setWhere: sql`(${tags.name}, ${tags.category}) is distinct from (excluded.name, excluded.category)`,
    });
  const rows = await tx
    .select({ id: tags.id, slug: tags.slug })
    .from(tags)
    .where(
      inArray(
        tags.slug,
        unique.map((r) => r.slug),
      ),
    );
  return new Map(rows.map((r) => [r.slug, r.id]));
}

/** Splits rows into chunks so one statement stays well under Postgres' parameter limit. */
function chunks<T>(rows: T[], size = 1000): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

/**
 * Free slugs for new games: "hades", else "hades-2", "hades-3"… Looks up every
 * slug the page could collide with in one query, then allocates in memory.
 */
async function allocateSlugs(tx: DbOrTx, wanted: string[]) {
  const bases = [...new Set(wanted)];
  const taken = new Set<string>();
  for (const part of chunks(bases)) {
    const rows = await tx
      .select({ slug: games.slug })
      .from(games)
      .where(
        or(
          inArray(games.slug, part),
          inArray(sql`substring(${games.slug} from '^(.*)-[0-9]+$')`, part),
        ),
      );
    for (const r of rows) taken.add(r.slug);
  }
  return wanted.map((base) => {
    for (let n = 1; ; n++) {
      const candidate = n === 1 ? base : `${base}-${n}`;
      if (!taken.has(candidate)) {
        taken.add(candidate);
        return candidate;
      }
    }
  });
}

const steamAppOf = (g: CatalogueGame) =>
  g.links
    .flatMap((l) => (l.kind === "steam" ? [/\/app\/(\d+)/.exec(l.url)?.[1]] : []))
    .find(Boolean);

/** Drops entries removed from the catalogue on purpose (see pruneGames). */
async function withoutExcluded(tx: DbOrTx, provider: string, page: CatalogueGame[]) {
  const keys = [
    ...page.map((g) => ({ provider, externalId: g.externalId })),
    ...page.flatMap((g) => {
      const app = steamAppOf(g);
      return app ? [{ provider: "steam", externalId: app }] : [];
    }),
  ];
  const excluded = new Set<string>();
  for (const part of chunks(keys)) {
    const rows = await tx
      .select({
        provider: catalogueExclusions.provider,
        externalId: catalogueExclusions.externalId,
      })
      .from(catalogueExclusions)
      .where(
        inArray(
          sql`(${catalogueExclusions.provider} || ':' || ${catalogueExclusions.externalId})`,
          part.map((k) => `${k.provider}:${k.externalId}`),
        ),
      );
    for (const r of rows) excluded.add(`${r.provider}:${r.externalId}`);
  }
  if (excluded.size === 0) return page;
  return page.filter((g) => {
    const app = steamAppOf(g);
    return !excluded.has(`${provider}:${g.externalId}`) && !(app && excluded.has(`steam:${app}`));
  });
}

/**
 * Stores one page of provider games under our own ids. Idempotent: running the
 * same page twice changes nothing. Returns how many games were new.
 *
 * Works in batches (a dozen statements per page, not per game) so that bulk
 * imports of hundreds of thousands of games finish in minutes, even against a
 * remote database.
 */
export async function storeGames(db: Db, provider: string, input: CatalogueGame[]) {
  // A source can list the same game twice in one page; the first entry wins.
  const unique = [...new Map(input.map((g) => [g.externalId, g])).values()];
  if (unique.length === 0) return 0;
  return db.transaction(async (tx) => {
    const page = await withoutExcluded(tx, provider, unique);
    if (page.length === 0) return 0;
    const platformIds = await upsertRefs(
      tx,
      platforms,
      page.flatMap((g) => g.platforms),
    );
    const genreIds = await upsertRefs(
      tx,
      genres,
      page.flatMap((g) => g.genres),
    );
    const tagIds = await upsertTags(
      tx,
      page.flatMap((g) => g.tags),
    );
    const companyIds = await upsertRefs(
      tx,
      companies,
      page.flatMap((g) => [...g.developers, ...g.publishers]),
    );

    const existing = await tx
      .select({ externalId: gameExternalIds.externalId, gameId: gameExternalIds.gameId })
      .from(gameExternalIds)
      .where(
        and(
          eq(gameExternalIds.provider, provider),
          inArray(
            gameExternalIds.externalId,
            page.map((g) => g.externalId),
          ),
        ),
      );
    const known = new Map(existing.map((e) => [e.externalId, e.gameId]));

    // Games this provider hasn't seen may already exist from another source:
    // match them by their exact store page so they aren't duplicated.
    const unseenLinks = page
      .filter((g) => !known.has(g.externalId))
      .flatMap((g) => g.links.map((l) => l.url));
    const byLink = new Map<string, string>();
    for (const part of chunks(unseenLinks)) {
      const rows = await tx
        .select({ url: gameLinks.url, gameId: gameLinks.gameId })
        .from(gameLinks)
        .where(inArray(gameLinks.url, part));
      for (const r of rows) byLink.set(r.url, r.gameId);
    }
    const matched = new Map<string, string>();
    for (const g of page) {
      if (known.has(g.externalId)) continue;
      const hit = g.links.map((l) => byLink.get(l.url)).find(Boolean);
      if (hit) matched.set(g.externalId, hit);
    }

    // Second chance: the same title released the same year is the same game
    // (stores list re-releases, like Skyrim and Skyrim Special Edition, separately).
    const unmatched = page.filter((g) => !known.has(g.externalId) && !matched.has(g.externalId));
    const sameTitle: { id: string; title: string; released: string | null }[] = [];
    for (const part of chunks(unmatched.map((g) => g.title.toLowerCase()))) {
      sameTitle.push(
        ...(await tx
          .select({ id: games.id, title: games.title, released: games.firstReleasedOn })
          .from(games)
          .where(inArray(sql`lower(${games.title})`, part))),
      );
    }
    for (const g of unmatched) {
      const year = g.firstReleasedOn?.slice(0, 4);
      const same = sameTitle.find(
        (r) =>
          r.title.toLowerCase() === g.title.toLowerCase() &&
          year &&
          r.released?.slice(0, 4) === year,
      );
      if (same) matched.set(g.externalId, same.id);
    }

    // A game described by a more trusted source keeps that description.
    const candidateIds = [...new Set([...known.values(), ...matched.values()])];
    const trustedElsewhere = new Set<string>();
    const knownElsewhere = new Set<string>();
    for (const part of chunks(candidateIds)) {
      const owners = await tx
        .select({ gameId: gameExternalIds.gameId, provider: gameExternalIds.provider })
        .from(gameExternalIds)
        .where(inArray(gameExternalIds.gameId, part));
      for (const o of owners) {
        if (o.provider === provider) continue;
        knownElsewhere.add(o.gameId);
        if (trustRank(o.provider) < trustRank(provider)) trustedElsewhere.add(o.gameId);
      }
    }

    const fieldsOf = (g: CatalogueGame) => ({
      title: g.title,
      summary: g.summary,
      coverUrl: g.coverUrl,
      firstReleasedOn: g.firstReleasedOn,
      kind: g.kind,
      popularity: g.popularity,
      primaryGenreId: (g.primaryGenre && genreIds.get(g.primaryGenre)) || null,
    });

    // Decide each game's fate. When several page entries land on one game
    // (duplicates in the source), the first describes it; the rest only
    // record that the provider knows it.
    const describes = new Map<string, CatalogueGame>(); // gameId → description to write
    const toInsert: CatalogueGame[] = [];
    const resolved = new Map<string, string>(); // externalId → gameId (filled after insert)
    for (const g of page) {
      const gameId = known.get(g.externalId) ?? matched.get(g.externalId);
      if (!gameId) {
        toInsert.push(g);
        continue;
      }
      resolved.set(g.externalId, gameId);
      if (!trustedElsewhere.has(gameId) && !describes.has(gameId)) describes.set(gameId, g);
    }

    const toUpdate = [...describes.entries()];
    for (const part of chunks(toUpdate, 500)) {
      const values = sql.join(
        part.map(([id, g]) => {
          const f = fieldsOf(g);
          return sql`(${id}::uuid, ${f.title}, ${f.summary}, ${f.coverUrl}, ${f.firstReleasedOn}::date,
                      ${f.kind}::game_kind, ${f.popularity}::real, ${f.primaryGenreId}::uuid)`;
        }),
        sql`, `,
      );
      // A source that lacks a cover, date, genre or summary doesn't erase one another source
      // (Steam art, say) filled in, nor does a label we drew replace real art, and neither does a date that only says the year (1 January)
      // replace another in it. Rows that wouldn't change are left alone.
      const summary = sql`case when v.summary = '' then ${games.summary} else v.summary end`;
      const coverUrl = sql`case
        when v.cover_url like ${`${OWN_LABELS}%`} and ${games.coverUrl} not like ${`${OWN_LABELS}%`}
        then ${games.coverUrl}
        else coalesce(v.cover_url, ${games.coverUrl}) end`;
      // Steam is asked every day about the games to come (core/releases.ts), so where it has one, a
      // source trusted less that thinks it's out already just hasn't heard of the delay.
      const delayed =
        trustRank(provider) > trustRank("steam")
          ? sql`or (v.first_released_on <= current_date and ${games.firstReleasedOn} > current_date
              and exists (select 1 from ${gameLinks} l
                           where l.game_id = ${games.id} and l.kind = 'steam'))`
          : sql``;
      const released = sql`case
        when (to_char(v.first_released_on, 'MM-DD') = '01-01'
              and extract(year from v.first_released_on) = extract(year from ${games.firstReleasedOn}))
          ${delayed}
        then ${games.firstReleasedOn}
        else coalesce(v.first_released_on, ${games.firstReleasedOn}) end`;
      const genre = sql`coalesce(v.primary_genre_id, ${games.primaryGenreId})`;
      await tx.execute(sql`
        update ${games} set
          title = v.title, summary = ${summary}, cover_url = ${coverUrl},
          first_released_on = ${released}, kind = v.kind,
          popularity = v.popularity, primary_genre_id = ${genre}
        from (values ${values}) as v(id, title, summary, cover_url, first_released_on, kind, popularity, primary_genre_id)
        where ${games.id} = v.id
          and (${games.title}, ${games.summary}, ${games.coverUrl}, ${games.firstReleasedOn},
               ${games.kind}, ${games.popularity}, ${games.primaryGenreId})
              is distinct from
              (v.title, ${summary}, ${coverUrl}, ${released}, v.kind, v.popularity, ${genre})`);
    }

    const slugs = await allocateSlugs(
      tx,
      toInsert.map((g) => g.slug),
    );
    for (const part of chunks(
      toInsert.map((g, i) => ({ g, slug: slugs[i] as string })),
      500,
    )) {
      const rows = await tx
        .insert(games)
        .values(part.map(({ g, slug }) => ({ ...fieldsOf(g), slug })))
        .returning({ id: games.id, slug: games.slug });
      const idBySlug = new Map(rows.map((r) => [r.slug, r.id]));
      for (const { g, slug } of part) {
        const id = idBySlug.get(slug);
        if (!id) throw new Error("Game insert returned no row");
        resolved.set(g.externalId, id);
        describes.set(id, g);
      }
    }
    const created = toInsert.length;

    for (const part of chunks(page, 500)) {
      await tx
        .insert(gameExternalIds)
        .values(
          part.map((g) => ({
            gameId: resolved.get(g.externalId) as string,
            provider,
            externalId: g.externalId,
            parentExternalId: g.parentExternalId,
          })),
        )
        .onConflictDoUpdate({
          target: [gameExternalIds.provider, gameExternalIds.externalId],
          // Only when the parent changed, so a repeat import rewrites nothing. synced_at then
          // records the last change, which is what an incremental sync needs to resume from.
          set: { parentExternalId: sql`excluded.parent_external_id`, syncedAt: new Date() },
          setWhere: sql`${gameExternalIds.parentExternalId} is distinct from excluded.parent_external_id`,
        });
    }

    // Games a more trusted source describes keep that description, but gaps
    // in it (no release date, genre or summary, or only a label we drew for a
    // cover) are filled from this one.
    const fillable = page.flatMap((g) => {
      const id = resolved.get(g.externalId);
      return id && !describes.has(id) ? [{ id, f: fieldsOf(g) }] : [];
    });
    for (const part of chunks(fillable, 500)) {
      const values = sql.join(
        part.map(
          ({ id, f }) =>
            sql`(${id}::uuid, ${f.firstReleasedOn}::date, ${f.primaryGenreId}::uuid, ${f.summary},
                 ${f.coverUrl})`,
        ),
        sql`, `,
      );
      const artless = sql`(v.cover_url is not null
        and (${games.coverUrl} is null or ${games.coverUrl} like ${`${OWN_LABELS}%`}))`;
      await tx.execute(sql`
        update ${games} set
          first_released_on = coalesce(${games.firstReleasedOn}, v.first_released_on),
          primary_genre_id = coalesce(${games.primaryGenreId}, v.primary_genre_id),
          summary = case when ${games.summary} = '' then v.summary else ${games.summary} end,
          cover_url = case when ${artless} then v.cover_url else ${games.coverUrl} end
        from (values ${values}) as v(id, first_released_on, primary_genre_id, summary, cover_url)
        where ${games.id} = v.id
          and ((${games.firstReleasedOn} is null and v.first_released_on is not null)
            or (${games.primaryGenreId} is null and v.primary_genre_id is not null)
            or (${games.summary} = '' and v.summary <> '')
            or ${artless})`);
    }

    // Replace the relations of every game this page describes. Platforms only
    // accumulate: Steam knows PC and Mac, Wikidata and IGDB know the consoles,
    // and a game rarely leaves a platform.
    const described = [...describes.entries()];
    // Platforms come from every source that knows the game, including ones a
    // more trusted source describes (Wikidata lists consoles Steam doesn't).
    const platformRows = page.flatMap((g) => {
      const id = resolved.get(g.externalId);
      if (!id) return [];
      return g.platforms.flatMap((p) => {
        const platformId = platformIds.get(p.slug);
        return platformId ? [{ gameId: id, platformId }] : [];
      });
    });
    const genreRows = described.flatMap(([id, g]) =>
      g.genres.flatMap((x) => {
        const genreId = genreIds.get(x.slug);
        return genreId ? [{ gameId: id, genreId }] : [];
      }),
    );
    const companyRows = described.flatMap(([id, g]) =>
      [
        ...g.developers.map((c) => ({ ref: c, role: "developer" as const })),
        ...g.publishers.map((c) => ({ ref: c, role: "publisher" as const })),
      ].flatMap(({ ref, role }) => {
        const companyId = companyIds.get(ref.slug);
        return companyId ? [{ gameId: id, companyId, role }] : [];
      }),
    );
    // One link per store; the first wins if a provider lists several.
    const linkRows = described.flatMap(([id, g]) =>
      [...new Map(g.links.map((l) => [l.kind, l])).values()].map((l) => ({
        gameId: id,
        kind: l.kind,
        url: l.url,
      })),
    );
    const tagRows = described.flatMap(([id, g]) =>
      g.tags.flatMap((t) => {
        const tagId = tagIds.get(t.slug);
        return tagId ? [{ gameId: id, tagId }] : [];
      }),
    );
    // Games someone else has described too: another provider, or Steam when it filled in the art
    // this one lacks (enrich.ts). A source that doesn't know every label only adds to theirs:
    // each Sunday, Wikidata used to take away what Steam had said about 120,000 games.
    const shared = new Set(KNOWS_ALL_LABELS.has(provider) ? [] : knownElsewhere);
    for (const part of chunks(described.flatMap(([id, g]) => (g.coverUrl ? [] : [id])))) {
      const rows = await tx
        .select({ id: games.id })
        .from(games)
        .where(and(inArray(games.id, part), isNotNull(games.coverUrl)));
      for (const r of rows) shared.add(r.id);
    }
    // Make each described game's relations exactly these: remove only the rows that
    // are gone, and insert below only the missing ones (deleting and re-inserting all of them
    // left a dead copy of every row behind on each import).
    const ids = described.map(([id]) => id);
    const list = (of: string[]) =>
      sql`(select value::uuid from jsonb_array_elements_text(${JSON.stringify(of)}::jsonb))`;
    for (const part of chunks(ids)) {
      const inPart = new Set(part);
      const keep = <R extends { gameId: string }>(rows: R[]) =>
        JSON.stringify(rows.filter((r) => inPart.has(r.gameId)));
      const forPart = list(part);
      const forItsOwn = list(part.filter((id) => !shared.has(id)));
      await tx.execute(sql`
        delete from ${gameGenres} t where t.game_id in ${forItsOwn} and not exists (
          select 1 from jsonb_to_recordset(${keep(genreRows)}::jsonb) as v("gameId" uuid, "genreId" uuid)
           where v."gameId" = t.game_id and v."genreId" = t.genre_id)`);
      await tx.execute(sql`
        delete from ${gameCompanies} t where t.game_id in ${forPart} and not exists (
          select 1 from jsonb_to_recordset(${keep(companyRows)}::jsonb)
                     as v("gameId" uuid, "companyId" uuid, role company_role)
           where v."gameId" = t.game_id and v."companyId" = t.company_id and v.role = t.role)`);
      await tx.execute(sql`
        delete from ${gameLinks} t where t.game_id in ${forPart} and not exists (
          select 1 from jsonb_to_recordset(${keep(linkRows)}::jsonb) as v("gameId" uuid, kind store_kind, url text)
           where v."gameId" = t.game_id and v.kind = t.kind and v.url = t.url)`);
      await tx.execute(sql`
        delete from ${gameTags} t where t.game_id in ${forItsOwn} and not exists (
          select 1 from jsonb_to_recordset(${keep(tagRows)}::jsonb) as v("gameId" uuid, "tagId" uuid)
           where v."gameId" = t.game_id and v."tagId" = t.tag_id)`);
    }
    for (const part of chunks(platformRows))
      await tx.insert(gamePlatforms).values(part).onConflictDoNothing();
    for (const part of chunks(genreRows))
      await tx.insert(gameGenres).values(part).onConflictDoNothing();
    for (const part of chunks(companyRows))
      await tx.insert(gameCompanies).values(part).onConflictDoNothing();
    for (const part of chunks(linkRows))
      await tx.insert(gameLinks).values(part).onConflictDoNothing();
    for (const part of chunks(tagRows))
      await tx.insert(gameTags).values(part).onConflictDoNothing();
    return created;
  });
}

/** Sets parent_game_id for every game whose provider parent has now been imported. */
export async function linkParents(db: DbOrTx, provider: string) {
  const result = await db.execute(sql`
    update ${games} g
    set parent_game_id = parent.game_id
    from ${gameExternalIds} child
    join ${gameExternalIds} parent
      on parent.provider = child.provider and parent.external_id = child.parent_external_id
    where child.game_id = g.id
      and child.provider = ${provider}
      and g.parent_game_id is distinct from parent.game_id
  `);
  return result.count;
}

export interface SyncResult {
  pages: number;
  games: number;
  created: number;
  linked: number;
  /** Games removed because the source says they don't belong (software, adult). */
  pruned: number;
}

/**
 * Deletes games that turned out not to belong in the catalogue (software,
 * adult-only), as judged by `byProvider`. Never one that someone has logged,
 * queued, pinned, listed or recommended, or that a source more trusted than `byProvider`
 * knows (Wikidata can't remove what Steam accepted; nothing removes the seed's).
 * Deleted games are remembered in catalogue_exclusions so imports don't
 * bring them back. Returns how many were deleted.
 */
export async function pruneGames(
  db: DbOrTx,
  gameIds: string[],
  byProvider: string,
  reason: string,
) {
  const trusted = TRUST.filter((p) => trustRank(p) < trustRank(byProvider));
  let pruned = 0;
  for (const part of chunks([...new Set(gameIds)])) {
    await db.transaction(async (tx) => {
      // What to remember before the rows (and their links) are gone.
      const doomed = await tx
        .select({ id: games.id })
        .from(games)
        .where(
          and(
            inArray(games.id, part),
            sql`not exists (select 1 from saves s where s.game_id = ${games.id})`,
            sql`not exists (select 1 from library_entries l where l.game_id = ${games.id})`,
            sql`not exists (select 1 from profile_slots p where p.game_id = ${games.id})`,
            sql`not exists (select 1 from list_items li where li.game_id = ${games.id})`,
            sql`not exists (select 1 from recommendations r where r.game_id = ${games.id})`,
            trusted.length > 0
              ? sql`not exists (select 1 from game_external_ids e
                                where e.game_id = ${games.id} and e.provider in ${trusted})`
              : sql`true`,
          ),
        );
      const ids = doomed.map((d) => d.id);
      if (ids.length === 0) return;
      const externals = await tx
        .select({ provider: gameExternalIds.provider, externalId: gameExternalIds.externalId })
        .from(gameExternalIds)
        .where(inArray(gameExternalIds.gameId, ids));
      const steamApps = await tx
        .select({ url: gameLinks.url })
        .from(gameLinks)
        .where(and(inArray(gameLinks.gameId, ids), eq(gameLinks.kind, "steam")));
      const exclusions = [
        ...externals.filter((e) => e.provider !== "steam"),
        ...steamApps.flatMap((l) => {
          const app = /\/app\/(\d+)/.exec(l.url)?.[1];
          return app ? [{ provider: "steam", externalId: app }] : [];
        }),
      ].map((e) => ({ ...e, reason }));
      if (exclusions.length > 0) {
        await tx.insert(catalogueExclusions).values(exclusions).onConflictDoNothing();
      }
      // parent_game_id has no foreign key: detach editions of deleted games.
      await tx.update(games).set({ parentGameId: null }).where(inArray(games.parentGameId, ids));
      await tx.delete(games).where(inArray(games.id, ids));
      pruned += ids.length;
    });
  }
  return pruned;
}

/** Our games for a provider's external ids and/or Steam app ids. */
export async function gamesFor(
  db: DbOrTx,
  provider: string,
  refs: { externalIds: string[]; steamAppIds: number[] },
) {
  const ids: string[] = [];
  for (const part of chunks(refs.externalIds)) {
    const rows = await db
      .select({ id: gameExternalIds.gameId })
      .from(gameExternalIds)
      .where(
        and(eq(gameExternalIds.provider, provider), inArray(gameExternalIds.externalId, part)),
      );
    ids.push(...rows.map((r) => r.id));
  }
  const urls = refs.steamAppIds.map((id) => `https://store.steampowered.com/app/${id}/`);
  for (const part of chunks(urls)) {
    const rows = await db
      .select({ id: gameLinks.gameId })
      .from(gameLinks)
      .where(and(eq(gameLinks.kind, "steam"), inArray(gameLinks.url, part)));
    ids.push(...rows.map((r) => r.id));
  }
  return ids;
}

/** Pulls games from a provider into our database: a full import, or only changes since a date. */
export async function syncCatalogue(
  db: Db,
  provider: GameProvider,
  options: { updatedSince?: Date; onPage?: (result: SyncResult) => void } = {},
): Promise<SyncResult> {
  const result: SyncResult = { pages: 0, games: 0, created: 0, linked: 0, pruned: 0 };
  for await (const page of provider.fetchGames({ updatedSince: options.updatedSince })) {
    result.created += await storeGames(db, provider.name, page);
    result.pages++;
    result.games += page.length;
    options.onPage?.(result);
  }
  result.linked = await linkParents(db, provider.name);
  if (provider.unsuitable) {
    result.pruned = await pruneGames(
      db,
      await gamesFor(db, provider.name, provider.unsuitable),
      provider.name,
      "software or adult-only",
    );
  }
  return result;
}

/** When the last sync from this provider happened, for incremental syncs. */
export async function lastSyncedAt(db: DbOrTx, provider: string): Promise<Date | null> {
  const [row] = await db
    .select({ at: sql<Date | null>`max(${gameExternalIds.syncedAt})` })
    .from(gameExternalIds)
    .where(eq(gameExternalIds.provider, provider));
  return row?.at ? new Date(row.at) : null;
}

/** Games whose parent has not been imported yet. Useful for spotting gaps. */
export async function countUnlinkedParents(db: DbOrTx, provider: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(gameExternalIds)
    .innerJoin(games, eq(games.id, gameExternalIds.gameId))
    .where(
      and(
        eq(gameExternalIds.provider, provider),
        isNotNull(gameExternalIds.parentExternalId),
        isNull(games.parentGameId),
      ),
    );
  return row?.n ?? 0;
}
