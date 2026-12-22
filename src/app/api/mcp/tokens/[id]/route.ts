import { createRevokeTokenHandler } from "@/lib/mcp/manage";
import { resolveMcpManageContext } from "@/lib/server/mcp-routes";

const handleRevoke = createRevokeTokenHandler({
  resolveContext: resolveMcpManageContext,
});

/** Revokes one of the signed-in owner's MCP tokens. */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleRevoke(request, id);
}
