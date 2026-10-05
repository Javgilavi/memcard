import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";

export interface Viewer {
  id: string;
  name: string;
  handle: string;
  image: string | null;
}

/** The signed-in user for this request, or null. Cached per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const { id, name, image } = session.user;
  return { id, name, image: image ?? null, handle: String(session.user.handle) };
});

/**
 * Re-reads the session from the database and rewrites the cached session cookie,
 * so a new name, handle or picture shows at once instead of after the cache expires.
 */
export async function refreshViewer() {
  await auth.api.getSession({ headers: await headers(), query: { disableCookieCache: true } });
}

/** For pages and actions that need a signed-in user. */
export async function requireViewer(returnTo?: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(returnTo ? `/sign-in?next=${encodeURIComponent(returnTo)}` : "/sign-in");
  return viewer;
}
