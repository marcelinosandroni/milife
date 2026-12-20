/**
 * Pure MCP token primitives: generation, SHA-256 hashing (peppered with
 * MCP_TOKEN_SECRET) and scope parsing. No I/O; safe for the CLI and the server.
 *
 * Raw tokens are shown once and never stored: `mcp_tokens.token_hash` holds
 * only the 64-char lowercase hex digest.
 */

import { createHash, randomBytes } from "node:crypto";

export const MCP_TOKEN_PREFIX = "mlf_";
export const MCP_TOKEN_SCOPES = ["read", "write"] as const;
export type McpTokenScope = (typeof MCP_TOKEN_SCOPES)[number];

export interface GeneratedMcpToken {
  token: string;
  tokenHash: string;
}

/** Derives the 64-char hex digest persisted in `mcp_tokens.token_hash`. */
export function hashMcpToken(token: string, secret: string): string {
  if (!secret) {
    throw new Error("MCP_TOKEN_SECRET is required to hash MCP tokens");
  }
  return createHash("sha256").update(`${secret}:${token}`).digest("hex");
}

/** Generates a fresh opaque bearer token: `mlf_` + 32 random bytes (base64url). */
export function generateMcpToken(secret: string): GeneratedMcpToken {
  const token = `${MCP_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { token, tokenHash: hashMcpToken(token, secret) };
}

/** Parses a comma-separated scope list, rejecting unknown or empty scopes. */
export function parseMcpScopes(value: string): McpTokenScope[] {
  const scopes = value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  if (scopes.length === 0) {
    throw new RangeError("At least one scope is required (read, write)");
  }
  for (const scope of scopes) {
    if (!MCP_TOKEN_SCOPES.includes(scope as McpTokenScope)) {
      throw new RangeError(`Unknown MCP scope: ${scope}`);
    }
  }
  return [...new Set(scopes)] as McpTokenScope[];
}
