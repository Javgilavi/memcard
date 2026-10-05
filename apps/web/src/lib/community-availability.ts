/** Previews share production data and do not run pending migrations. */
export function communityAvailable() {
  return process.env.VERCEL_ENV !== "preview";
}
