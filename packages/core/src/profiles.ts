import type { DbOrTx } from "@memcard/db";
import { games, profileSlots, users } from "@memcard/db/schema";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { findPreset, isOwnUploadedAvatar, isSocialAvatar } from "./avatars.ts";
import { CoreError } from "./errors.ts";
import { isGoty, primaryGenreSlug } from "./games.ts";
import { assertWithinLimit } from "./limits.ts";
import { assertCanPostPublicly, assertNotSuspended } from "./standing.ts";
import {
  handleFromText,
  handleSchema,
  type ProfileInput,
  parse,
  profileInputSchema,
} from "./validation.ts";

const publicColumns = {
  id: users.id,
  handle: users.handle,
  name: users.name,
  image: users.image,
  bio: users.bio,
  createdAt: users.createdAt,
};

/**
 * A profile and its four slots. Both are looked up by handle at the same time,
 * so the page waits for one database round trip instead of two.
 */
export async function getProfileByHandle(db: DbOrTx, handle: string) {
  const byHandle = eq(sql`lower(${users.handle})`, handle.toLowerCase());
  const [[user], slots] = await Promise.all([
    db.select(publicColumns).from(users).where(byHandle),
    db
      .select({
        position: profileSlots.position,
        id: games.id,
        slug: games.slug,
        title: games.title,
        coverUrl: games.coverUrl,
        firstReleasedOn: games.firstReleasedOn,
        primaryGenre: primaryGenreSlug,
        goty: isGoty,
      })
      .from(profileSlots)
      .innerJoin(users, eq(users.id, profileSlots.userId))
      .innerJoin(games, eq(games.id, profileSlots.gameId))
      .where(byHandle)
      .orderBy(asc(profileSlots.position)),
  ]);
  if (!user) return null;
  return { ...user, slots };
}

export type Profile = NonNullable<Awaited<ReturnType<typeof getProfileByHandle>>>;

export async function isHandleTaken(db: DbOrTx, handle: string, exceptUserId?: string) {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(sql`lower(${users.handle})`, handle.toLowerCase()),
        exceptUserId ? ne(users.id, exceptUserId) : undefined,
      ),
    );
  return Boolean(row);
}

/** Validates a requested handle, or derives a free one from a name or email when none is given. */
export async function resolveNewHandle(
  db: DbOrTx,
  requested: string | undefined,
  fallbackText: string,
) {
  if (requested) {
    const handle = parse(z.object({ handle: handleSchema }), { handle: requested }).handle;
    if (await isHandleTaken(db, handle)) {
      throw new CoreError("conflict", "That handle is taken", { handle: "That handle is taken" });
    }
    return handle;
  }
  const base = handleFromText(fallbackText);
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = attempt === 0 ? base : `${base.slice(0, 16)}${attempt + 1}`;
    if (!(await isHandleTaken(db, candidate))) return candidate;
  }
  return `${base.slice(0, 12)}${Math.floor(Math.random() * 1e6)}`;
}

export async function updateProfile(db: DbOrTx, userId: string, input: ProfileInput) {
  const data = parse(profileInputSchema, input);
  await assertWithinLimit(db, userId, "profile");
  // A new name or bio is public text: it waits for a verified address. So is a handle, but
  // that one can be chosen freely at sign-up.
  const [current] = await db
    .select({ name: users.name, bio: users.bio, handle: users.handle })
    .from(users)
    .where(eq(users.id, userId));
  if (current && (current.name !== data.name || (data.bio && current.bio !== data.bio)))
    await assertCanPostPublicly(db, userId);
  if (current && current.handle !== data.handle) await assertNotSuspended(db, userId);
  if (await isHandleTaken(db, data.handle, userId)) {
    throw new CoreError("conflict", "That handle is taken", { handle: "That handle is taken" });
  }
  await db.update(users).set(data).where(eq(users.id, userId));
  return data;
}

/** Replaces the four profile slots. Pass game ids in display order; `null` leaves a slot empty. */
export async function setSlots(db: DbOrTx, userId: string, gameIds: (string | null)[]) {
  const ids = parse(z.array(z.uuid().nullable()).max(4), gameIds);
  await assertWithinLimit(db, userId, "profile");
  const filled = ids.flatMap((gameId, i) => (gameId ? [{ gameId, position: i + 1 }] : []));
  if (new Set(filled.map((s) => s.gameId)).size !== filled.length) {
    throw new CoreError("invalid", "A game can only fill one slot");
  }
  await db.transaction(async (tx) => {
    await tx.delete(profileSlots).where(eq(profileSlots.userId, userId));
    if (filled.length > 0) {
      await tx.insert(profileSlots).values(filled.map((s) => ({ userId, ...s })));
    }
  });
}

/**
 * Sets the user's picture: a built-in preset (`preset:<id>`), an image the
 * app has already stored (`/media/avatars/...`), or `null` for initials.
 * Uploading and resizing happen in the app; core only accepts known forms.
 */
export async function setAvatar(db: DbOrTx, userId: string, image: string | null) {
  await assertWithinLimit(db, userId, "profile");
  // Presets are ours; an uploaded picture is the player's own content, so it waits for verification.
  if (image !== null && isOwnUploadedAvatar(image, userId)) await assertCanPostPublicly(db, userId);
  if (image !== null && !findPreset(image) && !isOwnUploadedAvatar(image, userId)) {
    throw new CoreError("invalid", "That picture can't be used");
  }
  await db.update(users).set({ image }).where(eq(users.id, userId));
}

/**
 * Cleans what a sign-up hands us before the account exists. Email sign-up
 * accepts any name and picture in its request, so the name is trimmed to the
 * profile limit and the picture kept only if it's a preset or comes from
 * Google or Discord sign-in. Nothing here fails: social sign-in must not.
 */
export function newAccountProfile(input: { name?: string | null; image?: string | null }) {
  // Never part of the email: the name is public.
  const name = (input.name ?? "").trim().slice(0, 50) || "Player";
  const image =
    input.image && (findPreset(input.image) || isSocialAvatar(input.image)) ? input.image : null;
  return { name, image };
}
