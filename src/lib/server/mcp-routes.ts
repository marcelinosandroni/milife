import "server-only";
import { createSupabaseRepos } from "@/lib/adapters/supabase";
import type { McpManageContextResolver } from "@/lib/mcp/manage";
import { createSupabaseUserClient } from "./supabase";
import { extractSupabaseAccessToken } from "./supabase-cookie";

/**
 * Default context for the MCP management routes: resolves the signed-in owner
 * from the Supabase session cookie and scopes the repositories to that user's
 * JWT (RLS applies). Unauthenticated requests yield `null` → 401.
 */
export const resolveMcpManageContext: McpManageContextResolver = async (request) => {
  const accessToken = extractSupabaseAccessToken(request.headers.get("cookie"));
  if (!accessToken) return null;

  const client = createSupabaseUserClient(accessToken);
  const { data, error } = await client.auth.getUser(accessToken);
  if (error || !data.user) return null;

  return {
    ownerId: data.user.id,
    repos: createSupabaseRepos(client).mcp,
    secret: process.env.MCP_TOKEN_SECRET ?? null,
    now: new Date(),
  };
};
