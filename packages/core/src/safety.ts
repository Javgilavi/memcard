import { lists, reviews } from "@memcard/db/schema";
import { type AnyColumn, and, eq, sql } from "drizzle-orm";
import { notBlockedWith } from "./blocks.ts";

/**
 * Conditions for what moderation and blocking keep out of a listing. Each takes
 * `safety`: false where the tables and columns from migration 0016 may not
 * exist yet (previews share the production database and never migrate it), and
 * then adds no condition at all.
 */
export interface SafetyOptions {
  /** Defaults to true. */
  safety?: boolean;
}

/** Reviews moderators didn't hide. */
export const reviewShown = (options: SafetyOptions = {}) =>
  options.safety === false ? undefined : eq(reviews.isHidden, false);

/**
 * Reviews moderators didn't hide, for counting, on a `reviews` row named
 * `row`. Read through to_jsonb so it also works on a database without the
 * is_hidden column yet: game stats, badges and Wrapped run in previews too.
 */
export const shownReview = (row: string) =>
  sql.raw(`not coalesce((to_jsonb(${row}) ->> 'is_hidden')::boolean, false)`);

/**
 * Shelves anyone may see: not kept private by their owner, and not hidden by moderators. Every
 * query that shows shelves (or their names) to others goes through it.
 */
export const shelfShown = and(eq(lists.isPrivate, false), eq(lists.isHidden, false));

/**
 * A shelf's name as `reader` may see it: null while its owner keeps it private. For records that
 * outlive that choice, like someone's own old comment on it.
 */
export const shelfNameFor = (reader: string | AnyColumn) =>
  sql<
    string | null
  >`case when not ${lists.isPrivate} or ${lists.userId} = ${reader} then ${lists.title} end`;

/** Not by someone the viewer blocked, or who blocked the viewer. */
export const notBlocked = (
  viewerId: string | null | undefined,
  author: AnyColumn,
  options: SafetyOptions = {},
) => (options.safety === false ? undefined : notBlockedWith(viewerId, author));
