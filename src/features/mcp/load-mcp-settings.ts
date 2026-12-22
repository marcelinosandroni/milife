import "server-only";
import type { McpAuditView, McpTokenView } from "@/lib/mcp/manage";
import { MCP_AUDIT_DEFAULT_LIMIT, toAuditView, toTokenView } from "@/lib/mcp/manage";
import { createActionContext } from "@/lib/server/action-context";

export interface McpSettingsData {
  tokens: McpTokenView[];
  audit: McpAuditView[];
}

/**
 * Loads the owner's MCP tokens and recent audit entries for `/settings/mcp`.
 * Uses the same session-gated context as the other private screens, so RLS
 * scopes every query to the signed-in owner.
 */
export async function loadMcpSettingsData(): Promise<McpSettingsData> {
  const context = await createActionContext();
  const [tokens, audit] = await Promise.all([
    context.repos.mcp.listTokens(context.userId),
    context.repos.mcp.listRecentAudit(context.userId, MCP_AUDIT_DEFAULT_LIMIT),
  ]);
  return {
    tokens: tokens.map(toTokenView),
    audit: audit.map(toAuditView),
  };
}
