import { absoluteUrl, siteOrigin } from "./site";

/**
 * Sign-in for AI assistants (OAuth through Better Auth, lib/auth.ts). A player connects an
 * assistant on the consent page (/connect) and it gets tokens for memcard's personal MCP
 * endpoint, /mcp/me. The public endpoint, /mcp, needs no sign-in.
 *
 * Scopes: `diary:read` reads the player's diary and library; `diary:write` logs plays and
 * sets statuses. `openid`, `profile` and `offline_access` are the standard ones assistants
 * ask for (who signed in, their name, staying connected). No scope gives the email address.
 */
export const ASSISTANT_SCOPES = [
  "openid",
  "profile",
  "offline_access",
  "diary:read",
  "diary:write",
];

/** The personal MCP endpoint: the protected resource tokens are issued for (RFC 8707). */
export const mcpAccountUrl = () => absoluteUrl("/mcp/me");

/** Better Auth's issuer: the site's origin plus its base path. */
export const authIssuer = () => `${siteOrigin()}/api/auth`;

/** Where the personal endpoint's protected-resource metadata lives (RFC 9728). */
export const mcpAccountMetadataUrl = () =>
  absoluteUrl("/.well-known/oauth-protected-resource/mcp/me");
