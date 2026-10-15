/** Likes, the inbox and lists use tables that previews (production data, no migrations) may not have yet. */
export function socialAvailable() {
  return process.env.VERCEL_ENV !== "preview";
}
