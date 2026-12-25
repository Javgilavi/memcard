import type { DbOrTx } from "@memcard/db";
import { discordChannels } from "@memcard/db/schema";
import { and, eq, isNull } from "drizzle-orm";

/**
 * The channel of a Discord server where a player has what they finish and review posted, if they
 * ask for it. `DiaryNews` (saves.ts) says what's worth a post, and integrations/discord.ts sends it.
 */

const ofPlayer = (userId: string) => eq(discordChannels.userId, userId);

/** From now on, in the channel of this webhook instead of any other. */
export async function connectDiscord(
  db: DbOrTx,
  userId: string,
  webhook: { sealedAddress: string; name: string },
) {
  const values = { ...webhook, goneAt: null, createdAt: new Date() };
  await db
    .insert(discordChannels)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: discordChannels.userId, set: values });
}

export async function disconnectDiscord(db: DbOrTx, userId: string) {
  await db.delete(discordChannels).where(ofPlayer(userId));
}

/** For the player to see what's connected. The address isn't shown again, not even to them. */
export async function getDiscordChannel(db: DbOrTx, userId: string) {
  const [channel] = await db
    .select({
      name: discordChannels.name,
      since: discordChannels.createdAt,
      goneAt: discordChannels.goneAt,
    })
    .from(discordChannels)
    .where(ofPlayer(userId));
  return channel ?? null;
}

export type DiscordChannel = NonNullable<Awaited<ReturnType<typeof getDiscordChannel>>>;

/** Where to post, still sealed. Null when the player hasn't asked for it, or Discord lost it. */
export async function getDiscordAddress(db: DbOrTx, userId: string) {
  const [channel] = await db
    .select({ sealedAddress: discordChannels.sealedAddress })
    .from(discordChannels)
    .where(and(ofPlayer(userId), isNull(discordChannels.goneAt)));
  return channel?.sealedAddress ?? null;
}

/** Discord says that webhook isn't there any more. The player may have connected another since. */
export async function markDiscordGone(db: DbOrTx, userId: string, sealedAddress: string) {
  await db
    .update(discordChannels)
    .set({ goneAt: new Date() })
    .where(and(ofPlayer(userId), eq(discordChannels.sealedAddress, sealedAddress)));
}
