import "server-only";
import { createSupabaseRepos } from "@/lib/adapters/supabase";
import { createAiProvider } from "@/lib/ai/factory";
import { createMcpHandler, type McpHttpHandler } from "@/lib/mcp/server";
import { createMcpReadTools } from "@/lib/mcp/tools";
import { createWriteTools } from "@/lib/mcp/write-tools";
import { createSupabaseAdminClient } from "@/lib/server/supabase";

/**
 * MCP Streamable HTTP endpoint.
 *
 * Tokens are opaque (`mlf_...`), so there is no Supabase user session on the
 * request: the service-role client resolves the token hash and writes the
 * audit trail, with owner scoping derived from the token row itself.
 *
 * No `runtime`/`dynamic` route segment config: forbidden with
 * `cacheComponents`; POST handlers are dynamic by default.
 */

let handler: McpHttpHandler | null = null;

function getHandler(): McpHttpHandler {
  if (handler) {
    return handler;
  }
  const secret = process.env.MCP_TOKEN_SECRET;
  if (!secret) {
    throw new Error("MCP_TOKEN_SECRET is required for /api/mcp");
  }
  const repos = createSupabaseRepos(createSupabaseAdminClient());
  handler = createMcpHandler({
    repos: repos.mcp,
    tokenSecret: secret,
    tools: [
      ...createMcpReadTools({ repos, provider: createAiProvider(process.env) }),
      ...createWriteTools({ repos }),
    ],
  });
  return handler;
}

export async function POST(request: Request): Promise<Response> {
  return getHandler()(request);
}

export async function GET(): Promise<Response> {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32000, message: "Method not allowed: use POST" },
    }),
    {
      status: 405,
      headers: { Allow: "POST", "Content-Type": "application/json" },
    },
  );
}
