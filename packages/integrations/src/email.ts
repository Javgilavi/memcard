import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Transactional email (password resets). Two providers, both plain HTTPS APIs:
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
}

export interface EmailSender {
  email: string;
  name: string;
}

export type EmailConfig =
  | { provider: "brevo" | "resend"; apiKey: string; from: EmailSender }
  | { provider: "outbox"; dir: string; from: EmailSender };

type Env = Record<string, string | undefined>;

/** `memcard <hello@example.com>` or a bare address. */
export function parseSender(value: string): EmailSender | null {
  const match = value.trim().match(/^(?:(.*?)\s*<([^<>\s]+@[^<>\s]+)>|([^<>\s]+@[^<>\s]+))$/);
  if (!match) return null;
  const email = (match[2] ?? match[3]) as string;
  return { email, name: match[1]?.replace(/^"|"$/g, "").trim() || "memcard" };
}

/** The configured way to send email, or null when there's none (resets are then switched off). */
export function emailConfigFromEnv(env: Env = process.env): EmailConfig | null {
  const from = parseSender(env.EMAIL_FROM ?? "") ?? {
    email: "noreply@memcard.test",
    name: "memcard",
  };
  if (env.EMAIL_OUTBOX_DIR) return { provider: "outbox", dir: env.EMAIL_OUTBOX_DIR, from };
  if (!env.EMAIL_FROM || !parseSender(env.EMAIL_FROM)) return null;
  if (env.BREVO_API_KEY) return { provider: "brevo", apiKey: env.BREVO_API_KEY, from };
  if (env.RESEND_API_KEY) return { provider: "resend", apiKey: env.RESEND_API_KEY, from };
  return null;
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
          }),
          signal: AbortSignal.timeout(10_000),
        });
  const response = await request;
  // The key never appears in errors; the status says enough (401: bad key, 400: unverified sender).
  if (!response.ok)
    throw new Error(`${config.provider} refused the email (HTTP ${response.status})`);
}
