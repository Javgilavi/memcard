/**
 * Likes, the inbox, lists, reports and blocks use tables that previews (production data, no
 * migrations) may not have yet.
 */
export function socialAvailable() {
  return process.env.VERCEL_ENV !== "preview";
}
