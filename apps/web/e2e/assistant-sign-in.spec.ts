import { createHash, randomBytes } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { startFollowing } from "./database";
import { newSteamId, signUp, steamSays, uniqueHandle } from "./helpers";

// An AI assistant connecting to a player's account the way MCP clients do: it registers
// itself, sends the player to sign in and approve it on /connect, swaps the code for tokens
// (PKCE) and calls /mcp/me (lib/assistants.ts, lib/assistant-tokens.ts, app/connect).

// Like a real assistant (Claude uses https://claude.ai/api/mcp/auth_callback); the test
// browser answers it, so nothing leaves the machine.
const CALLBACK = "https://assistant.example/callback";
const SCOPES = "openid profile offline_access diary:read diary:write";

async function registerAssistant(request: APIRequestContext, name = "Test Assistant") {
  const res = await request.post("/api/auth/oauth2/register", {
    data: {
      client_name: name,
      redirect_uris: [CALLBACK],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: SCOPES,
    },
  });
  expect(res.status(), await res.text()).toBeLessThan(300);
  return (await res.json()).client_id as string;
}

function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

/** Starts the authorization in the browser and returns the URL the assistant gets back. */
async function authorize(page: Page, baseURL: string, clientId: string, challenge: string) {
  // Nothing listens on the callback: catch the redirect and answer it here.
  await page.route(`${new URL(CALLBACK).origin}/**`, (route) =>
    route.fulfill({ body: "back at the assistant" }),
  );
  const url = new URL("/api/auth/oauth2/authorize", baseURL);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: CALLBACK,
    scope: SCOPES,
    state: "state-123",
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: new URL("/mcp/me", baseURL).toString(),
  }).toString();
  await page.goto(url.toString());
}

async function exchange(
  request: APIRequestContext,
  baseURL: string,
  clientId: string,
  code: string,
  verifier: string,
) {
  const res = await request.post("/api/auth/oauth2/token", {
    form: {
      grant_type: "authorization_code",
      code,
      redirect_uri: CALLBACK,
      client_id: clientId,
      code_verifier: verifier,
      resource: new URL("/mcp/me", baseURL).toString(),
    },
  });
  expect(res.status(), await res.text()).toBe(200);
  return (await res.json()) as { access_token: string; refresh_token?: string; token_type: string };
}

async function mcp(baseURL: string, token: string) {
  const client = new Client({ name: "assistant-e2e", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("/mcp/me", baseURL), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

const text = (result: { content?: unknown }) =>
  (result.content as { text?: string }[]).map((c) => c.text ?? "").join("\n");

test("assistants find memcard's sign-in from /mcp/me", async ({ request }) => {
  const denied = await request.post("/mcp/me", {
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  });
  expect(denied.status()).toBe(401);
  expect(denied.headers()["www-authenticate"]).toMatch(
    /resource_metadata="[^"]+\/\.well-known\/oauth-protected-resource\/mcp\/me"/,
  );

  const resource = await (await request.get("/.well-known/oauth-protected-resource/mcp/me")).json();
  expect(resource.resource).toMatch(/\/mcp\/me$/);
  expect(resource.scopes_supported).toContain("diary:write");
  const issuer = resource.authorization_servers[0] as string;
  expect(issuer).toMatch(/\/api\/auth$/);

  const server = await (
    await request.get(`/.well-known/oauth-authorization-server${new URL(issuer).pathname}`)
  ).json();
  expect(server.issuer).toBe(issuer);
  expect(server.registration_endpoint).toMatch(/\/api\/auth\/oauth2\/register$/);
  expect(server.code_challenge_methods_supported).toContain("S256");
});

test("a player connects an assistant, which reads and writes their diary until disconnected", async ({
  page,
  request,
  baseURL,
  browser,
}) => {
  const handle = await signUp(page, "agent");
  const clientId = await registerAssistant(request);
  const { verifier, challenge } = pkce();
  await authorize(page, baseURL!, clientId, challenge);

  // Signed in already: straight to the consent page, which names the assistant and its powers.
  await expect(page).toHaveURL(/\/connect\?/);
  await expect(
    page.getByRole("heading", { name: "Connect Test Assistant to your memcard?" }),
  ).toBeVisible();
  await expect(page.getByText(/^Access goes to /)).toBeVisible();
  await expect(
    page.getByText("Log plays, rate and review games, and change their status for you"),
  ).toBeVisible();
  await expect(page.getByText("It can't see your email address or password")).toBeVisible();
  const returned = page.waitForRequest((r) => r.url().startsWith(CALLBACK));
  await page.getByRole("button", { name: "Allow" }).click();
  const back = new URL((await returned).url());
  expect(back.searchParams.get("state")).toBe("state-123");
  const code = back.searchParams.get("code");
  expect(code).toBeTruthy();

  const tokens = await exchange(request, baseURL!, clientId, code!, verifier);
  expect(tokens.token_type.toLowerCase()).toBe("bearer");

  const client = await mcp(baseURL!, tokens.access_token);
  try {
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "search_games",
        "get_game",
        "get_my_diary",
        "get_my_library",
        "suggest_games",
        "log_play",
        "set_game_status",
      ]),
    );
    expect(text(await client.callTool({ name: "get_my_diary", arguments: {} }))).toContain("empty");

    const logged = await client.callTool({
      name: "log_play",
      arguments: { slug: "hades", rating: 4.5, review: "Every run teaches you something." },
    });
    expect(logged.isError, text(logged)).toBeFalsy();
    expect(text(logged)).toMatch(/Logged Hades as finished, rated 4\.5 \/ 5\. http[^\s]+\/saves\//);

    const diary = await client.callTool({ name: "get_my_diary", arguments: {} });
    expect(text(diary)).toMatch(/Hades, 4\.5 \/ 5, reviewed/);

    // Who it was played with, among the people who follow the player.
    const other = await browser.newPage();
    const friend = await signUp(other, "friend");
    await other.close();
    await startFollowing(friend, handle);
    const together = await client.callTool({
      name: "log_play",
      arguments: { slug: "portal-2", played_with: [`@${friend}`, "somebody"] },
    });
    expect(text(together)).toContain(`, played with Player ${friend}.`);
    expect(text(together)).toMatch(/Not named, .+: somebody\.$/);

    const picked = await client.callTool({ name: "suggest_games", arguments: { limit: 3 } });
    expect(text(picked)).toMatch(/slug `[a-z0-9-]+`: Because you loved Hades/);

    await client.callTool({
      name: "set_game_status",
      arguments: { slug: "celeste", status: "queued" },
    });
    const queue = await client.callTool({
      name: "get_my_library",
      arguments: { status: "queued" },
    });
    expect(text(queue)).toContain("Celeste");
  } finally {
    await client.close();
  }

  await page.goto("/settings/connections");
  const section = page.locator("#assistants");
  await expect(section.getByText("Test Assistant")).toBeVisible();
  await expect(section.getByText("Can read your diary and log plays")).toBeVisible();
  await section.getByRole("button", { name: "Disconnect Test Assistant" }).click();
  await expect(section.getByText("No assistants connected")).toBeVisible();

  // Disconnecting works at once, not when the token expires.
  const after = await request.post("/mcp/me", {
    headers: {
      authorization: `Bearer ${tokens.access_token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  });
  expect(after.status()).toBe(401);
});

test("a signed-out player signs in on the way, and can say no", async ({
  page,
  request,
  baseURL,
  browser,
}) => {
  // An account to sign in with, made in another browser.
  const other = await browser.newPage();
  const handle = await signUp(other, "agent");
  await other.close();

  const clientId = await registerAssistant(request, "Curious Bot");
  const { challenge } = pkce();
  await authorize(page, baseURL!, clientId, challenge);

  await expect(page).toHaveURL(/\/sign-in\?/);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/connect\?/);
  await expect(
    page.getByRole("heading", { name: "Connect Curious Bot to your memcard?" }),
  ).toBeVisible();
  const returned = page.waitForRequest((r) => r.url().startsWith(CALLBACK));
  await page.getByRole("button", { name: "Cancel" }).click();
  const back = new URL((await returned).url());
  expect(back.searchParams.get("error")).toBe("access_denied");
  expect(back.searchParams.get("code")).toBeNull();
});

test("an assistant waits while the player signs up, or in, with Steam", async ({
  page,
  context,
  request,
  baseURL,
}) => {
  await steamSays(page, newSteamId());
  const clientId = await registerAssistant(request, "Patient Bot");
  const { challenge } = pkce();
  const asked = page.getByRole("heading", { name: "Connect Patient Bot to your memcard?" });
  await authorize(page, baseURL!, clientId, challenge);
  await page.getByRole("link", { name: "Continue with Steam" }).click();
  const handle = uniqueHandle("agent");
  await page.getByLabel("Handle").fill(handle);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(asked).toBeVisible();

  await context.clearCookies();
  await authorize(page, baseURL!, clientId, challenge);
  await page.getByRole("link", { name: "Continue with Steam" }).click();
  await expect(asked).toBeVisible();
});

test("tokens for other places, or none at all, are refused", async ({ request }) => {
  for (const authorization of ["Bearer not-a-real-token", "Basic Zm9vOmJhcg=="]) {
    const res = await request.post("/mcp/me", {
      headers: {
        authorization,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect(res.status()).toBe(401);
  }
});

test("registering takes a normal assistant, not a huge one", async ({ request }) => {
  const res = await request.post("/api/auth/oauth2/register", {
    data: { client_name: "x".repeat(9_000), redirect_uris: [CALLBACK] },
  });
  expect(res.status()).toBe(400);
  expect(await res.text()).toContain("too long");
});
