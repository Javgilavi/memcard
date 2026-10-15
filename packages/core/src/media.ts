import type { DbOrTx } from "@memcard/db";
import { mediaFiles } from "@memcard/db/schema";
import { eq, sql } from "drizzle-orm";
import { avatarKeyPrefix } from "./avatars.ts";

/**
 * Uploaded files kept in Postgres, for hosts without a lasting disk (Vercel).
 * Files are small (256 px WebP avatars), so the database is a fine home until
 * an object store is worth adding. The app's MediaStore decides where files go.
 */
export async function putMediaFile(db: DbOrTx, key: string, data: Buffer) {
  await db
    .insert(mediaFiles)
    .values({ key, data })
    .onConflictDoUpdate({ target: mediaFiles.key, set: { data } });
}

export async function getMediaFile(db: DbOrTx, key: string): Promise<Buffer | null> {
  const [row] = await db
    .select({ data: mediaFiles.data })
    .from(mediaFiles)
    .where(eq(mediaFiles.key, key));
  return row?.data ?? null;
}

export async function deleteMediaFile(db: DbOrTx, key: string) {
  await db.delete(mediaFiles).where(eq(mediaFiles.key, key));
}

/** Every picture a user uploaded, current or replaced: for when the account is deleted. */
export async function deleteUserMediaFiles(db: DbOrTx, userId: string) {
  const owner = avatarKeyPrefix(userId);
  if (!owner) return;
  // The owner part is [a-z0-9_-] only, so it's safe inside the pattern.
  await db
    .delete(mediaFiles)
    .where(sql`${mediaFiles.key} ~ ${`^avatars/${owner}-[0-9a-f]{12}\\.webp$`}`);
}
