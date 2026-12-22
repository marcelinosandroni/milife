import { createCreateTokenHandler, createListTokensHandler } from "@/lib/mcp/manage";
import { resolveMcpManageContext } from "@/lib/server/mcp-routes";

const handleList = createListTokensHandler({ resolveContext: resolveMcpManageContext });
const handleCreate = createCreateTokenHandler({
  resolveContext: resolveMcpManageContext,
});

/** Lists the signed-in owner's MCP tokens (never the hash or raw token). */
export async function GET(request: Request): Promise<Response> {
  return handleList(request);
}

/** Creates an MCP token; the raw token is returned once in this response. */
export async function POST(request: Request): Promise<Response> {
  return handleCreate(request);
}
