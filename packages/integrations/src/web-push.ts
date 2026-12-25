import {
  createCipheriv,
  createECDH,
  createHmac,
  createPrivateKey,
  randomBytes,
  sign,
} from "node:crypto";
import { keepInOutbox } from "./email.ts";

/**
 * Notifications a browser shows even with the site closed (web push). Each browser has an address
 * at its maker's push service and keys of its own. What we send goes sealed for that browser (RFC
 * 8291), so the service in between can't read it, and signed with the site's key (VAPID, RFC 8292),
 * so nobody else can write to an address that was given to us.
 */

const CURVE = "prime256v1";
const encode = (buffer: Buffer) => buffer.toString("base64url");
const decode = (text: string) => Buffer.from(text, "base64url");

/** Where one browser listens, as its `PushSubscription` says. */
export interface PushAddress {
  endpoint: string;
  /** The browser's public key and its secret, in base64url. */
  p256dh: string;
  auth: string;
}

/** The site's own pair of keys, in base64url: a browser only takes what the one it knows signed. */
export interface PushKeys {
  publicKey: string;
  privateKey: string;
}

export function createPushKeys(): PushKeys {
  const pair = createECDH(CURVE);
  const publicKey = pair.generateKeys();
  // Node leaves its leading zeros out, and the signature needs all 32 bytes.
  const privateKey = Buffer.concat([Buffer.alloc(32), pair.getPrivateKey()]).subarray(-32);
  return { publicKey: encode(publicKey), privateKey: encode(privateKey) };
}

/**
 * Who runs the push services browsers use: Google (Chrome, with an address of its own for its test
 * versions, Edge on Android, Opera, Samsung…), Mozilla, Apple and Microsoft. The address comes from
 * the visitor's browser and our server calls it, so any other host is refused.
 */
const SERVICES = [
  /^(fcm\.googleapis|jmt17\.google)\.com$/,
  /^([\w-]+\.)*push\.services\.mozilla\.com$/,
  /^([\w-]+\.)*push\.apple\.com$/,
  /^([\w-]+\.)*notify\.windows\.com$/,
];

/** Whether it's an address we can write to: at a service we know, with keys of the right size. */
export function isPushAddress({ endpoint, p256dh, auth }: PushAddress): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, host, hostname, username, password } = new URL(endpoint);
  const key = decode(p256dh);
  return (
    protocol === "https:" &&
    host === hostname && // No port of its own.
    !username &&
    !password &&
    SERVICES.some((service) => service.test(hostname)) &&
    key.length === 65 &&
    key[0] === 4 &&
    decode(auth).length === 16
  );
}

function hmac(key: Buffer, ...parts: (Buffer | string)[]) {
  const digest = createHmac("sha256", key);
  for (const part of parts) digest.update(part);
  return digest.digest();
}
const ONE = Buffer.from([1]);

function newPair() {
  const pair = createECDH(CURVE);
  pair.generateKeys();
  return pair;
}

/** Seals a message for one browser: a single record of "aes128gcm" (RFC 8188), as RFC 8291 says. */
export function sealPush(
  { p256dh, auth }: Pick<PushAddress, "p256dh" | "auth">,
  message: string,
  // New for each message; the test gives them the values of the standard's example.
  salt = randomBytes(16),
  pair = newPair(),
): Buffer {
  const theirs = decode(p256dh);
  const ours = pair.getPublicKey();
  const shared = hmac(decode(auth), pair.computeSecret(theirs));
  const secret = hmac(salt, hmac(shared, "WebPush: info\0", theirs, ours, ONE));
  const key = hmac(secret, "Content-Encoding: aes128gcm\0", ONE).subarray(0, 16);
  const nonce = hmac(secret, "Content-Encoding: nonce\0", ONE).subarray(0, 12);
  const cipher = createCipheriv("aes-128-gcm", key, nonce);
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096);
  return Buffer.concat([
    salt,
    recordSize,
    Buffer.from([ours.length]),
    ours,
    cipher.update(message, "utf8"),
    // Marks the last record.
    cipher.update(Buffer.from([2])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}

/** Says who sends it (VAPID), to this push service only and for half a day. */
function signature(endpoint: string, { publicKey, privateKey }: PushKeys, contact: string) {
  const point = decode(publicKey);
  const key = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      x: encode(point.subarray(1, 33)),
      y: encode(point.subarray(33)),
      d: privateKey,
    },
  });
  const claims = {
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: contact,
  };
  const unsigned = [{ typ: "JWT", alg: "ES256" }, claims]
    .map((part) => encode(Buffer.from(JSON.stringify(part))))
    .join(".");
  const signed = sign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${unsigned}.${encode(signed)}, k=${publicKey}`;
}

/** How long the push service keeps a message for a phone that's off. */
const KEEP_SECONDS = 24 * 60 * 60;

export type PushConfig =
  | {
      keys: PushKeys;
      /** A page or `mailto:` address where the push services find who runs the site. */
      contact: string;
    }
  /** Development and tests: a folder where messages are kept instead of sent. */
  | { outbox: string };

/**
 * Sends a message to one browser. "gone" when it no longer listens there (the player blocked
 * notifications, or removed the browser): forget the address. Throws when it couldn't be sent.
 */
export async function sendPush(
  config: PushConfig,
  address: PushAddress,
  message: string,
  options: { fetch?: typeof fetch } = {},
): Promise<"sent" | "gone"> {
  if (!isPushAddress(address)) return "gone";
  const { endpoint } = address;
  if ("outbox" in config) {
    await keepInOutbox(config.outbox, { endpoint, message });
    return "sent";
  }
  const response = await (options.fetch ?? fetch)(endpoint, {
    method: "POST",
    headers: {
      authorization: signature(endpoint, config.keys, config.contact),
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      ttl: String(KEEP_SECONDS),
    },
    body: new Uint8Array(sealPush(address, message)),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (response.ok) return "sent";
  if (response.status === 404 || response.status === 410) return "gone";
  // The address itself stays out of the log: whoever has it knows where that player listens.
  throw new Error(`${new URL(endpoint).hostname} refused a message (HTTP ${response.status})`);
}
