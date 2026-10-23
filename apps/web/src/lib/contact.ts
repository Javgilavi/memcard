import "server-only";

/** Where people write about privacy, appeals and urgent reports (CONTACT_EMAIL). */
export function contactEmail(): string | null {
  const value = process.env.CONTACT_EMAIL?.trim();
  return value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : null;
}
