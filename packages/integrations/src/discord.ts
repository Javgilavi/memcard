/**
 * Posts in a channel of a player's Discord server, through a webhook they made there:
 * https://docs.discord.com/developers/resources/webhook. There's nothing to register, because a
 * webhook's address is all it takes. Whoever has it can post, so it never goes in a log or an error.
 */
export interface DiscordWebhook {
  id: string;
  token: string;
}

const ADDRESS =
  /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d{1,2}\/)?webhooks\/(\d{17,20})\/([\w-]{60,100})\/?$/;

/** Reads what "Copy Webhook URL" gives. Null for any other address: we only ever write to Discord. */
export function parseDiscordWebhook(address: string): DiscordWebhook | null {
  const [, id, token] = ADDRESS.exec(address.trim()) ?? [];
  return id && token ? { id, token } : null;
}

export const discordAddress = ({ id, token }: DiscordWebhook) =>
  `https://discord.com/api/v10/webhooks/${id}/${token}`;

/** What it shows in the channel: a title that's a link, some text and a small picture. */
export interface DiscordPost {
  title: string;
  url: string;
  text?: string;
  picture?: string;
  /** Of its edge, like "#2f7a4f". */
  color?: string;
}

export interface DiscordOptions {
  fetch?: typeof fetch;
  /** How long to wait before asking again, in tests. */
  wait?: (ms: number) => Promise<unknown>;
}

const TIMEOUT_MS = 8_000;
/** Longer than this isn't worth a server's time: that post is lost. */
const LONGEST_WAIT_MS = 5_000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Discord's answer, or null when it says there's no such webhook (any more). */
async function ask(
  webhook: DiscordWebhook,
  init: RequestInit & { query?: string },
  { fetch: send = fetch, wait = pause }: DiscordOptions,
): Promise<Response | null> {
  const { query = "", ...request } = init;
  for (let attempt = 1; ; attempt++) {
    const response = await send(`${discordAddress(webhook)}${query}`, {
      ...request,
      headers: {
        "content-type": "application/json",
        // The form Discord asks for: https://docs.discord.com/developers/reference#user-agent
        "user-agent": "DiscordBot (https://github.com/Javgilavi/memcard, 1.0)",
      },
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return response;
    // Deleted, or with another token.
    if (response.status === 404 || response.status === 401) return null;
    const answer = (await response.json().catch(() => ({}))) as {
      code?: number;
      retry_after?: number;
    };
    const waitMs = (answer.retry_after ?? Number.POSITIVE_INFINITY) * 1000;
    if (response.status !== 429 || attempt > 1 || waitMs > LONGEST_WAIT_MS)
      throw new Error(`Discord refused (HTTP ${response.status}, code ${answer.code ?? "none"})`);
    await wait(waitMs);
  }
}

/** What the webhook is called there, or null if there's no such webhook. */
export async function getDiscordWebhookName(webhook: DiscordWebhook, options: DiscordOptions = {}) {
  const response = await ask(webhook, { method: "GET" }, options);
  if (!response) return null;
  const { name } = (await response.json()) as { name?: string | null };
  return name?.trim().slice(0, 100) || "Webhook";
}

/** As it's written: without this, the stars of "*fill*" would turn into italics. */
const plain = (text: string) =>
  text.replace(/[\\*_~`|[\]]/g, "\\$&").replace(/^(\s*)([#>-])/gm, "$1\\$2");

/** "gone" when there's no such webhook any more: forget it. Throws when it couldn't be sent. */
export async function postToDiscord(
  webhook: DiscordWebhook,
  from: { name: string; picture: string },
  { title, url, text, picture, color }: DiscordPost,
  options: DiscordOptions = {},
): Promise<"sent" | "gone"> {
  const message = {
    username: from.name,
    avatar_url: from.picture,
    // Whatever a name or a review says, it calls nobody: not even "@everyone".
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: plain(title).slice(0, 256),
        url,
        description: text && plain(text).slice(0, 4096),
        thumbnail: picture && { url: picture },
        color: color && Number.parseInt(color.slice(1), 16),
      },
    ],
  };
  // Without `wait`, Discord doesn't say whether the message was refused.
  const response = await ask(
    webhook,
    { method: "POST", query: "?wait=true", body: JSON.stringify(message) },
    options,
  );
  return response ? "sent" : "gone";
}
