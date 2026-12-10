import {
  createMcpHandler,
  originValidationResponse,
  requireBearerAuth,
} from "@modelcontextprotocol/server";
import { verifyAssistantToken } from "@/lib/assistant-tokens";
import { mcpAccountMetadataUrl, mcpAccountUrl } from "@/lib/assistants";
import { buildMcpServer } from "@/lib/mcp-server";
import { siteOrigin } from "@/lib/site";

/**
 * memcard's personal MCP endpoint: the public tools plus the signed-in player's diary,
 * library and logging (lib/mcp-server.ts). Without a valid token it answers 401 with a
 * WWW-Authenticate challenge pointing at its metadata, which is how assistants find
 * memcard's sign-in (lib/assistants.ts).
 */
const handler = createMcpHandler(
  ({ authInfo }) => {
    const userId = authInfo?.extra?.userId;
    return buildMcpServer(
      typeof userId === "string" ? { userId, scopes: authInfo?.scopes ?? [] } : undefined,
    );
  },
  { responseMode: "json" },
);

const gate = () =>
  requireBearerAuth({
    verifier: { verifyAccessToken: verifyAssistantToken },
    requiredScopes: ["diary:read"],
    resourceMetadataUrl: mcpAccountMetadataUrl(),
    expectedResource: new URL(mcpAccountUrl()),
  });

const allowedOrigins = () => [new URL(siteOrigin()).hostname, "localhost", "127.0.0.1"];

async function handle(request: Request) {
  const rejected = originValidationResponse(request, allowedOrigins());
  if (rejected) return rejected;
  const authInfo = await gate()(request);
  if (authInfo instanceof Response) return authInfo;
  return handler.fetch(request, { authInfo });
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
