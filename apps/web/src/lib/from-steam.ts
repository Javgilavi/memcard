import "server-only";
import { decryptSecret, encryptSecret, serverSecrets } from "@memcard/integrations/crypto";
import { cookies } from "next/headers";
import { z } from "zod";

/**
 * Someone without an account here who has just signed in to Steam: who they are there, sealed in a
 * cookie while they choose a handle on /sign-up/steam. Nothing about them is kept until they do.
 */
const COOKIE = "steam_sign_up";
const PATH = "/sign-up/steam";
const MINUTES = 30;

const comingSchema = z.object({
  /** What it's for, so that nothing else we seal can stand in for it. */
  is: z.literal("steam-sign-up"),
  until: z.number(),
  id: z.string(),
  name: z.string(),
  picture: z.string().nullable(),
  /** Where they were going. */
  next: z.string().nullable(),
  /** The signed request of an assistant that sent them here to be connected. */
  assistant: z.string().nullable(),
});

export type FromSteam = Omit<z.output<typeof comingSchema>, "is" | "until">;

export async function rememberFromSteam(who: FromSteam, base: string) {
  const sealed = encryptSecret(
    JSON.stringify({ ...who, is: "steam-sign-up", until: Date.now() + MINUTES * 60_000 }),
    serverSecrets()[0] ?? "",
  );
  (await cookies()).set(COOKIE, sealed, {
    httpOnly: true,
    sameSite: "lax",
    secure: base.startsWith("https"),
    maxAge: MINUTES * 60,
    path: PATH,
  });
}

/** Null when nobody comes from Steam, or it's been too long. */
export async function getFromSteam(): Promise<FromSteam | null> {
  const sealed = (await cookies()).get(COOKIE)?.value;
  if (!sealed) return null;
  try {
    const {
      is: _,
      until,
      ...who
    } = comingSchema.parse(JSON.parse(decryptSecret(sealed, serverSecrets())));
    return until > Date.now() ? who : null;
  } catch {
    return null;
  }
}

export async function forgetFromSteam() {
  (await cookies()).delete({ name: COOKIE, path: PATH });
}
