import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Transactional email (password resets, the weekly digest). Two providers, both plain HTTPS APIs:
 * - Brevo (BREVO_API_KEY): the free plan sends 300 emails a day from one
 *   verified address, so it works before we own a domain.
 * - Resend (RESEND_API_KEY): needs a verified domain to email anyone.
 * And an outbox for development and tests (EMAIL_OUTBOX_DIR): each email is
 * written to a JSON file instead of being sent.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Extra headers, such as List-Unsubscribe on the weekly digest. */
  headers?: Record<string, string>;
}

export interface EmailSender {
  email: string;
  name: string;
}

export type EmailConfig =
  | { provider: "brevo" | "resend"; apiKey: string; from: EmailSender }
  | { provider: "outbox"; dir: string; from: EmailSender };

type Env = Record<string, string | undefined>;

/** `memcard <hello@example.com>`, `"Name" <hello@example.com>` or a bare address. */
export function parseSender(value: string): EmailSender | null {
  // Plain string handling rather than one regex, which could backtrack badly on odd input.
  const text = value.trim();
  let email = text;
  let name = "";
  const open = text.lastIndexOf("<");
  if (open !== -1) {
    if (!text.endsWith(">")) return null;
    email = text.slice(open + 1, -1).trim();
    name = text.slice(0, open).trim();
    if (name.length >= 2 && name.startsWith('"') && name.endsWith('"'))
      name = name.slice(1, -1).trim();
  }
  return /^[^\s@<>]+@[^\s@<>]+$/.test(email) ? { email, name: name || "memcard" } : null;
}

const hasKey = (env: Env) => Boolean(env.BREVO_API_KEY || env.RESEND_API_KEY);

/**
 * Where development and tests keep what they'd send, if set. It's ignored on Vercel and whenever a
 * real provider key is set, so a copied .env can't silently stop real emails.
 */
export const outboxDir = (env: Env = process.env) =>
  hasKey(env) || env.VERCEL ? null : env.EMAIL_OUTBOX_DIR || null;

/**
 * The configured way to send email, or null when there's none (resets are
 * then switched off).
 */
export function emailConfigFromEnv(env: Env = process.env): EmailConfig | null {
  const from = parseSender(env.EMAIL_FROM ?? "");
  const outbox = outboxDir(env);
  if (outbox) {
    return {
      provider: "outbox",
      dir: outbox,
      from: from ?? { email: "noreply@memcard.test", name: "memcard" },
    };
  }
  if (!hasKey(env)) return null;
  if (!from) {
    console.warn("EMAIL_FROM is missing or not an email address, so emails are switched off.");
    return null;
  }
  if (env.BREVO_API_KEY) return { provider: "brevo", apiKey: env.BREVO_API_KEY, from };
  return { provider: "resend", apiKey: env.RESEND_API_KEY as string, from };
}

/**
 * Writes a message to a file of its own, named so that they sort by when they were sent. It gets
 * that name once it's whole, so that nobody reads half of one.
 */
export async function keepInOutbox(dir: string, message: object) {
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`);
  await writeFile(`${file}.part`, JSON.stringify(message));
  await rename(`${file}.part`, file);
}

export async function sendEmail(
  config: EmailConfig,
  message: EmailMessage,
  options: { fetch?: typeof fetch } = {},
): Promise<void> {
  if (config.provider === "outbox")
    return keepInOutbox(config.dir, { from: config.from, ...message });

  const doFetch = options.fetch ?? fetch;
  const request =
    config.provider === "brevo"
      ? doFetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "api-key": config.apiKey, "content-type": "application/json" },
          body: JSON.stringify({
            sender: config.from,
            to: [{ email: message.to }],
            subject: message.subject,
            textContent: message.text,
            htmlContent: message.html,
            ...(message.headers ? { headers: message.headers } : {}),
          }),
          signal: AbortSignal.timeout(10_000),
        })
      : doFetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            authorization: `Bearer ${config.apiKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            from: `${config.from.name} <${config.from.email}>`,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            html: message.html,
            ...(message.headers ? { headers: message.headers } : {}),
          }),
          signal: AbortSignal.timeout(10_000),
        });
  const response = await request;
  // The key never appears in errors; the status says enough (401: bad key, 400: unverified sender).
  if (!response.ok)
    throw new Error(`${config.provider} refused the email (HTTP ${response.status})`);
}
