import type { DbOrTx } from "@memcard/db";
import { games, listItems, lists, users } from "@memcard/db/schema";
import {
  type AnyColumn,
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lt,
  lte,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { notBlockedWith } from "./blocks.ts";
import { assertCanPostPublicly } from "./email-verification.ts";
import { CoreError, forbidden, notFound } from "./errors.ts";
import { type GameSummary, summaryColumns } from "./games.ts";
import { assertWithinLimit } from "./limits.ts";
import { parse } from "./validation.ts";

/**
 * Players' own lists of games ("Best roguelikes", "Played with my kids"),
 * called shelves in the interface (docs/09).
 * Lists are public, like the diary, unless moderators hid one: then only its
 * owner sees it (marked hidden), and it leaves game pages. Items keep an order (positions 1…n with
 * no gaps); a ranked list shows that order as numbers.
 */
export const MAX_LISTS = 100;
export const MAX_LIST_ITEMS = 100;

export const listInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give the shelf a name")
    .max(80, "Keep the name under 80 characters"),
  description: z
    .string()
    .trim()
    .max(1_000, "Keep the description under 1,000 characters")
    .default(""),
  ranked: z.boolean().default(false),
});
export type ListInput = z.input<typeof listInputSchema>;

const noteSchema = z.string().trim().max(280, "Keep the note under 280 characters");
const isId = (id: string) => z.uuid().safeParse(id).success;

/** Table-qualified, so it can't bind to a subquery's own columns (see outerGameId). */
const outerListId = sql.raw('"lists"."id"');

/** A list's likes, and its comments that moderators didn't hide. `listId` must be table-qualified. */
export const listReactions = (listId: SQL | AnyColumn) => ({
  likes: sql<number>`(select count(*) from list_likes l where l.list_id = ${listId})`.mapWith(
    Number,
  ),
  comments: sql<number>`(select count(*) from review_comments c
    where c.list_id = ${listId} and not c.is_hidden)`.mapWith(Number),
});

/** The list, locked until the transaction ends so positions change one edit at a time. */
async function ownList(tx: DbOrTx, userId: string, listId: string) {
  if (!isId(listId)) throw notFound("Shelf");
  const [list] = await tx.select().from(lists).where(eq(lists.id, listId)).for("update");
  if (!list) throw notFound("Shelf");
  if (list.userId !== userId) throw forbidden();
  return list;
}

/**
 * Closes gaps in a list's positions (1…n again), keeping the order. A game
 * deleted from the catalogue takes its item with it and leaves a gap; every
 * edit first repairs that, so positions stay exact. Cheap: at most 100 rows.
 */
async function renumber(tx: DbOrTx, listId: string) {
  await tx.execute(sql`
    update ${listItems} set position = r.n
    from (
      select game_id, row_number() over (order by position, created_at, game_id)::int as n
      from ${listItems} where list_id = ${listId}
    ) r
    where ${listItems.listId} = ${listId} and ${listItems.gameId} = r.game_id
      and ${listItems.position} <> r.n`);
}

async function requireGame(tx: DbOrTx, gameId: string) {
  if (!isId(gameId)) throw notFound("Game");
  const [game] = await tx.select({ id: games.id }).from(games).where(eq(games.id, gameId));
  if (!game) throw notFound("Game");
}

const itemCount = async (tx: DbOrTx, listId: string) => {
  const [row] = await tx.select({ n: count() }).from(listItems).where(eq(listItems.listId, listId));
  return row?.n ?? 0;
};

const touch = (tx: DbOrTx, listId: string) =>
  tx.update(lists).set({ updatedAt: new Date() }).where(eq(lists.id, listId));

/** Creates a list, optionally starting with one game (from "New list" on a game's page). */
export async function createList(
  db: DbOrTx,
  userId: string,
  input: ListInput,
  firstGameId?: string,
) {
  const values = parse(listInputSchema, input);
  await assertWithinLimit(db, userId, "shelf");
  // A shelf's name and description are public.
  await assertCanPostPublicly(db, userId);
  return db.transaction(async (tx) => {
    // One list at a time per player, so the limit holds under double submits.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    const [owned] = await tx.select({ n: count() }).from(lists).where(eq(lists.userId, userId));
    if ((owned?.n ?? 0) >= MAX_LISTS)
      throw new CoreError("conflict", `You can keep up to ${MAX_LISTS} shelves`);
    if (firstGameId) await requireGame(tx, firstGameId);
    const [list] = await tx
      .insert(lists)
      .values({ userId, ...values })
      .returning();
    if (!list) throw new Error("List was not created");
    if (firstGameId)
      await tx.insert(listItems).values({ listId: list.id, gameId: firstGameId, position: 1 });
    return list;
  });
}

export async function updateList(db: DbOrTx, userId: string, listId: string, input: ListInput) {
  const values = parse(listInputSchema, input);
  await assertWithinLimit(db, userId, "shelf");
  await assertCanPostPublicly(db, userId);
  await db.transaction(async (tx) => {
    await ownList(tx, userId, listId);
    await tx.update(lists).set(values).where(eq(lists.id, listId));
  });
}

export async function deleteList(db: DbOrTx, userId: string, listId: string) {
  await db.transaction(async (tx) => {
    await ownList(tx, userId, listId);
    await tx.delete(lists).where(eq(lists.id, listId));
  });
}

/** Adds a game at the end of the list. Adding one that's already there changes nothing. */
export async function addToList(
  db: DbOrTx,
  userId: string,
  listId: string,
  gameId: string,
  note = "",
) {
  const text = parse(noteSchema, note);
  await assertWithinLimit(db, userId, "shelf");
  if (text) await assertCanPostPublicly(db, userId);
  await db.transaction(async (tx) => {
    await ownList(tx, userId, listId);
    await renumber(tx, listId);
    await requireGame(tx, gameId);
    const n = await itemCount(tx, listId);
    const [already] = await tx
      .select({ position: listItems.position })
      .from(listItems)
      .where(and(eq(listItems.listId, listId), eq(listItems.gameId, gameId)));
    if (already) return;
    if (n >= MAX_LIST_ITEMS)
      throw new CoreError("conflict", `A shelf holds up to ${MAX_LIST_ITEMS} games`);
    await tx.insert(listItems).values({ listId, gameId, position: n + 1, note: text });
    await touch(tx, listId);
  });
}

/** Takes a game off the list and closes the gap. Removing one that isn't there changes nothing. */
export async function removeFromList(db: DbOrTx, userId: string, listId: string, gameId: string) {
  await db.transaction(async (tx) => {
    await ownList(tx, userId, listId);
    await renumber(tx, listId);
    if (!isId(gameId)) return;
    const [removed] = await tx
      .delete(listItems)
      .where(and(eq(listItems.listId, listId), eq(listItems.gameId, gameId)))
      .returning({ position: listItems.position });
    if (!removed) return;
    await tx
      .update(listItems)
      .set({ position: sql`${listItems.position} - 1` })
      .where(and(eq(listItems.listId, listId), gt(listItems.position, removed.position)));
    await touch(tx, listId);
  });
}

/** Moves a game to a position (1 is the top), shifting the games in between. Out-of-range moves stop at the ends. */
export async function moveListItem(
  db: DbOrTx,
  userId: string,
  listId: string,
  gameId: string,
  to: number,
) {
  await db.transaction(async (tx) => {
    await ownList(tx, userId, listId);
    await renumber(tx, listId);
    if (!isId(gameId)) throw notFound("Game");
    const [item] = await tx
      .select({ position: listItems.position })
      .from(listItems)
      .where(and(eq(listItems.listId, listId), eq(listItems.gameId, gameId)));
    if (!item) throw notFound("Game");
    const n = await itemCount(tx, listId);
    const from = item.position;
    const target = Math.min(Math.max(1, Math.trunc(to) || 1), n);
    if (target === from) return;
    const inList = eq(listItems.listId, listId);
    if (target < from) {
      await tx
        .update(listItems)
        .set({ position: sql`${listItems.position} + 1` })
        .where(and(inList, gte(listItems.position, target), lt(listItems.position, from)));
    } else {
      await tx
        .update(listItems)
        .set({ position: sql`${listItems.position} - 1` })
        .where(and(inList, gt(listItems.position, from), lte(listItems.position, target)));
    }
    await tx
      .update(listItems)
      .set({ position: target })
      .where(and(inList, eq(listItems.gameId, gameId)));
    await touch(tx, listId);
  });
}

export async function setListItemNote(
  db: DbOrTx,
  userId: string,
  listId: string,
  gameId: string,
  note: string,
) {
  const text = parse(noteSchema, note);
  await assertWithinLimit(db, userId, "shelf");
  if (text) await assertCanPostPublicly(db, userId);
  await db.transaction(async (tx) => {
    await ownList(tx, userId, listId);
    if (!isId(gameId)) throw notFound("Game");
    const updated = await tx
      .update(listItems)
      .set({ note: text })
      .where(and(eq(listItems.listId, listId), eq(listItems.gameId, gameId)))
      .returning({ gameId: listItems.gameId });
    if (updated.length === 0) throw notFound("Game");
    await touch(tx, listId);
  });
}

export type ListItem = GameSummary & { position: number; note: string };

/** A list with its owner and games in order, or null (also when it's hidden and the viewer isn't its owner). */
export async function getList(db: DbOrTx, listId: string, viewerId?: string | null) {
  if (!isId(listId)) return null;
  const [list] = await db
    .select({
      id: lists.id,
      title: lists.title,
      description: lists.description,
      ranked: lists.ranked,
      isHidden: lists.isHidden,
      createdAt: lists.createdAt,
      updatedAt: lists.updatedAt,
      owner: { id: users.id, handle: users.handle, name: users.name, image: users.image },
    })
    .from(lists)
    .innerJoin(users, eq(users.id, lists.userId))
    .where(eq(lists.id, listId));
  if (!list || (list.isHidden && list.owner.id !== viewerId)) return null;
  const items: ListItem[] = await db
    .select({ ...summaryColumns, position: listItems.position, note: listItems.note })
    .from(listItems)
    .innerJoin(games, eq(games.id, listItems.gameId))
    .where(eq(listItems.listId, listId))
    .orderBy(asc(listItems.position), asc(listItems.createdAt), asc(listItems.gameId));
  return { ...list, items };
}

export type ListDetail = NonNullable<Awaited<ReturnType<typeof getList>>>;

/**
 * A player's lists, most recently changed first, each with its size and first
 * four games. Hidden ones only when the player is the viewer.
 */
export async function listUserLists(db: DbOrTx, userId: string, viewerId?: string | null) {
  const rows = await db
    .select({
      id: lists.id,
      title: lists.title,
      description: lists.description,
      ranked: lists.ranked,
      isHidden: lists.isHidden,
      updatedAt: lists.updatedAt,
      count:
        sql<number>`(select count(*) from list_items i where i.list_id = ${outerListId})`.mapWith(
          Number,
        ),
      ...listReactions(outerListId),
    })
    .from(lists)
    .where(
      and(eq(lists.userId, userId), viewerId === userId ? undefined : eq(lists.isHidden, false)),
    )
    .orderBy(desc(lists.updatedAt), asc(lists.id));
  if (rows.length === 0) return [];
  const previews = await db
    .select({ ...summaryColumns, listId: listItems.listId })
    .from(listItems)
    .innerJoin(games, eq(games.id, listItems.gameId))
    .where(
      and(
        inArray(
          listItems.listId,
          rows.map((r) => r.id),
        ),
        lte(listItems.position, 4),
      ),
    )
    .orderBy(asc(listItems.position));
  return rows.map((row) => ({
    ...row,
    games: previews.filter((p) => p.listId === row.id).map(({ listId: _, ...game }) => game),
  }));
}

export type ListPreview = Awaited<ReturnType<typeof listUserLists>>[number];

/** The viewer's lists for one game's "Add to a list" menu: which already hold it. */
export async function getListsForGame(db: DbOrTx, userId: string, gameId: string) {
  if (!isId(gameId)) return [];
  return db
    .select({
      id: lists.id,
      title: lists.title,
      has: sql<boolean>`exists(select 1 from list_items i
        where i.list_id = ${outerListId} and i.game_id = ${gameId})`,
      count:
        sql<number>`(select count(*) from list_items i where i.list_id = ${outerListId})`.mapWith(
          Number,
        ),
    })
    .from(lists)
    .where(eq(lists.userId, userId))
    .orderBy(desc(lists.updatedAt), asc(lists.id));
}

/**
 * Lists that feature a game, for its page: most recently changed first.
 * Leaves out shelves by people the viewer blocked or who blocked them.
 */
export async function listListsWithGame(
  db: DbOrTx,
  gameId: string,
  options: { viewerId?: string | null; limit?: number } = {},
) {
  return db
    .select({
      id: lists.id,
      title: lists.title,
      owner: { handle: users.handle, name: users.name },
      count:
        sql<number>`(select count(*) from list_items i where i.list_id = ${outerListId})`.mapWith(
          Number,
        ),
    })
    .from(listItems)
    .innerJoin(lists, eq(lists.id, listItems.listId))
    .innerJoin(users, eq(users.id, lists.userId))
    .where(
      and(
        eq(listItems.gameId, gameId),
        eq(lists.isHidden, false),
        notBlockedWith(options.viewerId, lists.userId),
      ),
    )
    .orderBy(desc(lists.updatedAt), asc(lists.id))
    .limit(options.limit ?? 4);
}
