import { createAuditHandler } from "@/lib/mcp/manage";
import { resolveMcpManageContext } from "@/lib/server/mcp-routes";

const handleAudit = createAuditHandler({ resolveContext: resolveMcpManageContext });

/** Recent MCP tool calls (audit_log) for the signed-in owner. */
export async function GET(request: Request): Promise<Response> {
  return handleAudit(request);
}
