import { createMcpHandler, originValidationResponse } from "@modelcontextprotocol/server";
import { buildMcpServer } from "@/lib/mcp-server";
import { siteOrigin } from "@/lib/site";

/**
 * memcard's MCP endpoint (Streamable HTTP, stateless): a fresh server per request, nothing
 * kept between them, plain JSON answers. See lib/mcp-server.ts for the tools.
 */
const handler = createMcpHandler(() => buildMcpServer(), { responseMode: "json" });

// Browsers may call it only from memcard itself; MCP clients send no Origin and pass.
const allowedOrigins = () => [new URL(siteOrigin()).hostname, "localhost", "127.0.0.1"];

async function handle(request: Request) {
  const rejected = originValidationResponse(request, allowedOrigins());
  if (rejected) return rejected;
  return handler.fetch(request);
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
