/** Vercel previews share production data but do not apply migrations. */
export function dailyAvailable() {
  return process.env.VERCEL_ENV !== "preview";
}
