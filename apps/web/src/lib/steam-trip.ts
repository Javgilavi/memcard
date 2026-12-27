import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";

/** What a trip to Steam's sign-in page is for, in a cookie until they're back. */
const tripSchema = z.object({
  /** Comes back in the address too: ties Steam's reply to this browser. */
  state: z.string().min(1),
  /** Signing in or up with Steam, rather than connecting it to the account they're in. */
  signingIn: z.boolean(),
  next: z.string().nullable(),
  /** The signed request of an assistant that sent them to sign in (lib/assistants.ts). */
  assistant: z.string().nullable(),
});

type Trip = z.output<typeof tripSchema>;

const COOKIE = "steam_connect_state";
const PATH = "/api/connect/steam";
/** Browsers drop cookies over 4 KB: something longer than this stays behind. */
const upTo = (length: number, text: string | null) => (text && text.length <= length ? text : null);

export async function rememberTrip(trip: Trip, base: string) {
  const kept = { ...trip, next: upTo(500, trip.next), assistant: upTo(1500, trip.assistant) };
  (await cookies()).set(COOKIE, Buffer.from(JSON.stringify(kept)).toString("base64url"), {
    httpOnly: true,
    sameSite: "lax",
    secure: base.startsWith("https"),
    maxAge: 600,
    path: PATH,
  });
}

/** The trip they're back from, once. Null when it isn't theirs, or it took too long. */
export async function endTrip(state: string | null): Promise<Trip | null> {
  const jar = await cookies();
  const kept = jar.get(COOKIE)?.value;
  jar.delete({ name: COOKIE, path: PATH });
  if (!kept) return null;
  try {
    const trip = tripSchema.parse(JSON.parse(Buffer.from(kept, "base64url").toString()));
    return trip.state === state ? trip : null;
  } catch {
    return null;
  }
}
