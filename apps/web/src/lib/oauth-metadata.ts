import "server-only";
import {
  oauthProviderAuthServerMetadata,
  oauthProviderOpenIdConfigMetadata,
} from "@better-auth/oauth-provider";
import { ASSISTANT_SCOPES, authIssuer, mcpAccountUrl } from "./assistants";
import { auth } from "./auth";
import { absoluteUrl } from "./site";

/**
 * The discovery documents assistants read before signing a player in (served under
 * /.well-known). Better Auth lives under /api/auth, so its issuer has a path and the
 * standard locations at the site root are provided here.
 */
export const authorizationServerMetadata = oauthProviderAuthServerMetadata(auth);
export const openIdConfiguration = oauthProviderOpenIdConfigMetadata(auth);

/** RFC 9728: which authorization server issues tokens for /mcp/me, and which scopes it takes. */
export function protectedResourceMetadata() {
  return Response.json(
    {
      resource: mcpAccountUrl(),
      authorization_servers: [authIssuer()],
      scopes_supported: ASSISTANT_SCOPES,
      bearer_methods_supported: ["header"],
      resource_name: "memcard",
      resource_documentation: absoluteUrl("/llms.txt"),
    },
    { headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
