import "server-only";
import { oauthProviderResourceClient } from "@better-auth/oauth-provider/resource-client";
import { isAppConnected } from "@memcard/core";
import { getDb } from "@memcard/db";
import { type AuthInfo, OAuthError, OAuthErrorCode } from "@modelcontextprotocol/server";
import { authIssuer, mcpAccountUrl } from "./assistants";
import { getAuth } from "./auth";

const createResource = () => oauthProviderResourceClient(getAuth()).getActions();
let resource: ReturnType<typeof createResource> | undefined;

/**
 * Checks an assistant's access token for /mcp/me: signed by memcard (the JWT plugin's keys),
 * issued for /mcp/me, not expired, and for a player who hasn't since disconnected that
 * assistant in Settings (a disconnect takes effect at once, not when the token expires).
 */
export async function verifyAssistantToken(token: string): Promise<AuthInfo> {
  resource ??= createResource();
  let payload: Awaited<ReturnType<typeof resource.verifyBearerToken>>;
  try {
    payload = await resource.verifyBearerToken(token, {
      verifyOptions: { audience: mcpAccountUrl(), issuer: authIssuer() },
    });
  } catch {
    throw new OAuthError(
      OAuthErrorCode.InvalidToken,
      "The access token is invalid or has expired.",
    );
  }
  const userId = typeof payload.sub === "string" ? payload.sub : null;
  const clientId =
    typeof payload.azp === "string"
      ? payload.azp
      : typeof payload.client_id === "string"
        ? payload.client_id
        : null;
  if (!userId || !clientId || !(await isAppConnected(getDb(), userId, clientId))) {
    throw new OAuthError(
      OAuthErrorCode.InvalidToken,
      "This assistant isn't connected to a memcard account.",
    );
  }
  return {
    token,
    clientId,
    scopes: typeof payload.scope === "string" ? payload.scope.split(" ").filter(Boolean) : [],
    expiresAt: typeof payload.exp === "number" ? payload.exp : undefined,
    resource: new URL(mcpAccountUrl()),
    extra: { userId },
  };
}
