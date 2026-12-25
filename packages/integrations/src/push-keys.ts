import type { DbOrTx } from "@memcard/db";
import { serverKeys } from "@memcard/db/schema";
import { eq } from "drizzle-orm";
import { decryptSecret, encryptSecret } from "./crypto.ts";
import { createPushKeys, type PushKeys } from "./web-push.ts";

const NAME = "push";

/**
 * The site's keys for notifications (web-push.ts). They're made the first time someone needs them
 * and kept sealed in the database, so there's nothing to set up. Browsers only listen to the pair
 * they were given: with another one, every player would have to turn notifications on again. So it
 * throws if none of the server's secrets opens the private one, rather than make new ones (it may
 * be a server that uses the live database with a secret of its own).
 */
export async function pushKeys(db: DbOrTx, secrets: readonly string[]): Promise<PushKeys> {
  const [secret] = secrets;
  if (!secret) throw new Error("A server secret is required");
  const kept = async () => {
    const [pair] = await db.select().from(serverKeys).where(eq(serverKeys.name, NAME));
    return pair
      ? { publicKey: pair.publicKey, privateKey: decryptSecret(pair.privateKey, secrets) }
      : null;
  };
  const found = await kept();
  if (found) return found;
  const made = createPushKeys();
  await db
    .insert(serverKeys)
    .values({ ...made, name: NAME, privateKey: encryptSecret(made.privateKey, secret) })
    .onConflictDoNothing();
  // Another server may have been first.
  return (await kept()) ?? made;
}
