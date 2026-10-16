import { reviews } from "@memcard/db/schema";
import { type AnyColumn, eq } from "drizzle-orm";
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

/** Not by someone the viewer blocked, or who blocked the viewer. */
export const notBlocked = (
  viewerId: string | null | undefined,
  author: AnyColumn,
  options: SafetyOptions = {},
) => (options.safety === false ? undefined : notBlockedWith(viewerId, author));
