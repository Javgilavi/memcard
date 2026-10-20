import { mkdir, writeFile } from "node:fs/promises";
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

/**
 * The configured way to send email, or null when there's none (resets are
 * then switched off). The outbox is for development and tests only: it's
 * ignored on Vercel and whenever a real provider key is set, so a copied
 * .env can't silently stop real emails.
 */
export function emailConfigFromEnv(env: Env = process.env): EmailConfig | null {
  const hasKey = Boolean(env.BREVO_API_KEY || env.RESEND_API_KEY);
  const from = parseSender(env.EMAIL_FROM ?? "");
  if (env.EMAIL_OUTBOX_DIR && !hasKey && !env.VERCEL) {
    return {
      provider: "outbox",
      dir: env.EMAIL_OUTBOX_DIR,
      from: from ?? { email: "noreply@memcard.test", name: "memcard" },
    };
  }
  if (!hasKey) return null;
  if (!from) {
    console.warn("EMAIL_FROM is missing or not an email address, so emails are switched off.");
    return null;
  }
  if (env.BREVO_API_KEY) return { provider: "brevo", apiKey: env.BREVO_API_KEY, from };
  return { provider: "resend", apiKey: env.RESEND_API_KEY as string, from };
}

export async function sendEmail(
  config: EmailConfig,
  message: EmailMessage,
  options: { fetch?: typeof fetch } = {},
): Promise<void> {
  if (config.provider === "outbox") {
    await mkdir(config.dir, { recursive: true });
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`;
    await writeFile(join(config.dir, name), JSON.stringify({ from: config.from, ...message }));
    return;
  }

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
