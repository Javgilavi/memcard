import { describe, expect, it } from "vitest";
import {
  discordAddress,
  getDiscordWebhookName,
  parseDiscordWebhook,
  postToDiscord,
} from "../src/discord.ts";

const TOKEN = "aB3-_".repeat(14).slice(0, 68);
const webhook = { id: "1234567890123456789", token: TOKEN };
const from = { name: "memcard", picture: "https://example.test/icon.png" };
const hades = { title: "Ana finished Hades", url: "https://example.test/saves/1" };

/** Answers each request with the next of these, and keeps what was asked. */
function discord(...answers: Response[]) {
  const asked: { url: string; init: RequestInit }[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    asked.push({ url, init });
    return answers.shift() ?? new Response(null, { status: 500 });
  }) as unknown as typeof fetch;
  return { asked, fetch: fake };
}

describe("a webhook's address", () => {
  it("is what Discord copies, from any of its apps", () => {
    for (const start of [
      "https://discord.com/api/webhooks",
      "https://discordapp.com/api/webhooks",
      "https://ptb.discord.com/api/webhooks",
      "https://canary.discord.com/api/v10/webhooks",
    ])
      expect(parseDiscordWebhook(` ${start}/${webhook.id}/${TOKEN} `)).toEqual(webhook);
    expect(parseDiscordWebhook(discordAddress(webhook))).toEqual(webhook);
  });

  it("is nothing else: we only write to Discord", () => {
    for (const address of [
      "",
      `http://discord.com/api/webhooks/${webhook.id}/${TOKEN}`,
      `https://discord.com.example.test/api/webhooks/${webhook.id}/${TOKEN}`,
      `https://example.test/https://discord.com/api/webhooks/${webhook.id}/${TOKEN}`,
      `https://me@discord.com/api/webhooks/${webhook.id}/${TOKEN}`,
      `https://discord.com:8443/api/webhooks/${webhook.id}/${TOKEN}`,
      `https://discord.com/api/webhooks/${webhook.id}/../../users/@me/${TOKEN}`,
      `https://discord.com/api/webhooks/${webhook.id}/${TOKEN}/slack`,
      `https://discord.com/api/webhooks/${webhook.id}/${TOKEN.slice(0, 20)}`,
      `https://discord.com/api/webhooks/${webhook.id}`,
    ])
      expect(parseDiscordWebhook(address), address).toBeNull();
  });
});

describe("posting in a channel", () => {
  it("sends a card that calls nobody, and waits to know it arrived", async () => {
    const { asked, fetch } = discord(Response.json({ id: "1" }));
    const text = "4½/5\n“*Best* game_ever [see](https://example.test) @everyone”";
    const card = { ...hades, text, picture: "https://example.test/hades.webp", color: "#b3262e" };
    expect(await postToDiscord(webhook, from, card, { fetch })).toBe("sent");
    expect(asked[0]?.url).toBe(
      `https://discord.com/api/v10/webhooks/${webhook.id}/${TOKEN}?wait=true`,
    );
    expect(JSON.parse(String(asked[0]?.init.body))).toEqual({
      username: "memcard",
      avatar_url: "https://example.test/icon.png",
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: "Ana finished Hades",
          url: "https://example.test/saves/1",
          description: "4½/5\n“\\*Best\\* game\\_ever \\[see\\](https://example.test) @everyone”",
          thumbnail: { url: "https://example.test/hades.webp" },
          color: 0xb3262e,
        },
      ],
    });
  });

  it("knows a webhook that's gone, by its number or its token", async () => {
    const gone = () => [
      Response.json({ message: "Unknown Webhook", code: 10015 }, { status: 404 }),
      Response.json({ message: "Invalid Webhook Token", code: 50027 }, { status: 401 }),
    ];
    for (const answer of gone())
      expect(await postToDiscord(webhook, from, hades, discord(answer))).toBe("gone");
    for (const answer of gone())
      expect(await getDiscordWebhookName(webhook, discord(answer))).toBeNull();
  });

  it("waits once when Discord asks to, if it isn't long", async () => {
    const busy = (seconds: number) =>
      Response.json(
        { message: "You are being rate limited.", retry_after: seconds },
        { status: 429 },
      );
    const waited: number[] = [];
    const wait = async (ms: number) => waited.push(ms);
    const once = discord(busy(0.5), Response.json({ id: "1" }));
    expect(await postToDiscord(webhook, from, hades, { ...once, wait })).toBe("sent");
    expect(waited).toEqual([500]);
    const twice = postToDiscord(webhook, from, hades, { ...discord(busy(1), busy(1)), wait });
    await expect(twice).rejects.toThrow("HTTP 429");
    const long = postToDiscord(webhook, from, hades, { ...discord(busy(600)), wait });
    await expect(long).rejects.toThrow("HTTP 429");
    expect(waited).toEqual([500, 1000]);
  });

  it("says why when Discord refuses, without the address", async () => {
    const forum = Response.json({ message: "…", code: 220001 }, { status: 400 });
    const refused = await postToDiscord(webhook, from, hades, discord(forum)).catch((e) => e);
    expect(String(refused)).toContain("HTTP 400, code 220001");
    expect(String(refused)).not.toContain(TOKEN);
  });

  it("reads what the webhook is called", async () => {
    const name = (value: unknown) =>
      getDiscordWebhookName(webhook, discord(Response.json({ name: value })));
    expect(await name(" Captain Hook ")).toBe("Captain Hook");
    expect(await name(null)).toBe("Webhook");
  });
});
