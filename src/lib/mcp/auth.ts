/**
 * Bearer-token authentication for the MCP endpoint.
 *
 * MCP clients authenticate with an opaque token issued by `pnpm mcp:token`.
 * Only its SHA-256 hash is stored in `mcp_tokens`; lookup by hash must use the
 * service-role client (there is no Supabase session on an MCP request).
 */

import type { McpRepo, McpScope, McpToken } from "@/lib/domain/ports";
import { hashMcpToken } from "./token";

const BEARER_PATTERN = /^Bearer\s+(\S+)$/i;

export type AuthResult =
  | { ok: true; token: McpToken }
  | { ok: false; status: 401; reason: "missing_token" | "invalid_token" };

export interface AuthenticateOptions {
  repos: Pick<McpRepo, "findTokenByHash">;
  secret: string;
}

/** Extracts the raw token from an `Authorization: Bearer <token>` header. */
export function extractBearerToken(
  authorization: string | null | undefined,
): string | null {
  if (!authorization) {
    return null;
  }
  const match = BEARER_PATTERN.exec(authorization.trim());
  return match?.[1] ?? null;
}

export function hasScope(token: Pick<McpToken, "scopes">, scope: McpScope): boolean {
  return token.scopes.includes(scope);
}

/**
 * Resolves the bearer token to a live (non-revoked) `mcp_tokens` row.
 * Missing, malformed, unknown and revoked tokens all yield a 401.
 */
export async function authenticateBearer(
  authorization: string | null | undefined,
  options: AuthenticateOptions,
): Promise<AuthResult> {
  const raw = extractBearerToken(authorization);
  if (!raw) {
    return { ok: false, status: 401, reason: "missing_token" };
  }
  const tokenHash = hashMcpToken(raw, options.secret);
  const token = await options.repos.findTokenByHash(tokenHash);
  if (!token || token.revokedAt !== null) {
    return { ok: false, status: 401, reason: "invalid_token" };
  }
  return { ok: true, token };
}
