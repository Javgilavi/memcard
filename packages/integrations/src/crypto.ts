import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * The server's secrets, the one in use first. BETTER_AUTH_SECRETS ("2:new,1:old", Better Auth's
 * own format) lets BETTER_AUTH_SECRET be replaced: everything new uses its first entry,
 * and the rest only open what was sealed before.
 */
export function serverSecrets(env: Record<string, string | undefined> = process.env): string[] {
  const listed = (env.BETTER_AUTH_SECRETS ?? "")
    .split(",")
    .map((entry) => entry.slice(entry.indexOf(":") + 1).trim());
  return [...new Set([...listed, env.BETTER_AUTH_SECRET ?? ""])].filter(Boolean);
}

/**
 * Encrypts secrets users give us (a personal Steam Web API key) with
 * AES-256-GCM, keyed from the server secret. Stored as base64 "iv.tag.data".
 */
function keyFrom(secret: string) {
  if (!secret || secret.length < 16)
    throw new Error("A server secret of 16+ characters is required");
  return createHash("sha256").update(`memcard:secrets:${secret}`).digest();
}

export function encryptSecret(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

/** Opens a sealed secret with whichever of the server's secrets sealed it. */
export function decryptSecret(sealed: string, secrets: string | readonly string[]): string {
  let failure: unknown = new Error("A server secret is required");
  for (const secret of typeof secrets === "string" ? [secrets] : secrets) {
    try {
      return open(sealed, secret);
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

function open(sealed: string, secret: string): string {
  const [iv, tag, data] = sealed.split(".").map((p) => Buffer.from(p, "base64"));
  if (!iv || !tag || !data) throw new Error("Malformed secret");
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
