import "server-only";
import { getSuspension, needsEmailVerification } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { emailAvailable } from "./email";
import { socialAvailable } from "./social-availability";

export interface Viewer {
  id: string;
  name: string;
  handle: string;
  image: string | null;
}

/**
 * Better Auth, for pages and actions. It's the biggest thing the server loads and setting it up
 * asks the database, so it stays asleep until something needs it.
 */
export const loadAuth = async () => (await import("./auth")).getAuth();

const getSession = cache(async () => {
  // Nobody is signed in without this cookie, which is most requests: visitors and crawlers. Better
  // Auth would say the same, but after a quiet while they would wait for it and the database.
  const names = (await cookies()).getAll().map((cookie) => cookie.name);
  if (!names.some((name) => name.endsWith("better-auth.session_token"))) return null;
  return (await loadAuth()).api.getSession({ headers: await headers() });
});

/** The signed-in user for this request, or null. Cached per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const session = await getSession();
  if (!session) return null;
  const { id, name, image } = session.user;
  return { id, name, image: image ?? null, handle: String(session.user.handle) };
});

/** The signed-in player's own address, for Settings. Never part of `Viewer`, which pages pass around. */
export const getViewerEmail = async () => (await getSession())?.user.email ?? null;

/**
 * The signed-in player's address while it still waits to be verified, or null.
 * Older accounts have `emailVerified` false too but no pending mark, so the
 * database decides (one indexed lookup, skipped once the session says verified).
 */
export const getPendingVerification = cache(async (): Promise<{ email: string } | null> => {
  if (!emailAvailable()) return null;
  const session = await getSession();
  if (!session || session.user.emailVerified) return null;
  return (await needsEmailVerification(getDb(), session.user.id))
    ? { email: session.user.email }
    : null;
});

/** The suspension the signed-in player is under (until when, and the notice that says why), or null. */
export const getViewerSuspension = cache(async () => {
  if (!socialAvailable()) return null;
  const viewer = await getViewer();
  return viewer ? getSuspension(getDb(), viewer.id) : null;
});

/** Why the signed-in player can't write a review now, for the forms to say so, or null. */
export async function reviewLock(): Promise<"unverified" | "suspended" | null> {
  const [suspension, pending] = await Promise.all([
    getViewerSuspension(),
    getPendingVerification(),
  ]);
  return suspension ? "suspended" : pending ? "unverified" : null;
}

/** Whether they signed in within the last day, for what a password would be asked for if they had one. */
export async function signedInLately() {
  const auth = await loadAuth();
  const session = await auth.api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });
  return session !== null && Date.now() - session.session.createdAt.getTime() < 24 * 60 * 60 * 1000;
}

/**
 * Re-reads the session from the database and rewrites the cached session cookie,
 * so a new name, handle or picture shows at once instead of after the cache expires.
 */
export async function refreshViewer() {
  const auth = await loadAuth();
  await auth.api.getSession({ headers: await headers(), query: { disableCookieCache: true } });
}

/** For pages and actions that need a signed-in user. */
export async function requireViewer(returnTo?: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(returnTo ? `/sign-in?next=${encodeURIComponent(returnTo)}` : "/sign-in");
  return viewer;
}
