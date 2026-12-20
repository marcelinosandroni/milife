/**
 * Token issuing/revocation helpers shared by the CLI and tests.
 * The raw token leaves this module exactly once and is never persisted.
 */

import type { McpRepo, McpScope } from "@/lib/domain/ports";
import { generateMcpToken } from "./token.ts";

export interface IssueMcpTokenInput {
  ownerId: string;
  name: string;
  scopes: readonly McpScope[];
  secret: string;
}

export interface IssuedMcpToken {
  id: string;
  name: string;
  scopes: McpScope[];
  tokenHash: string;
  /** Shown once; only its hash is stored in `mcp_tokens`. */
  token: string;
}

export async function issueMcpToken(
  repos: Pick<McpRepo, "createToken">,
  input: IssueMcpTokenInput,
): Promise<IssuedMcpToken> {
  const name = input.name.trim();
  if (!name) {
    throw new RangeError("Token name is required");
  }
  if (input.scopes.length === 0) {
    throw new RangeError("At least one scope is required");
  }
  const { token, tokenHash } = generateMcpToken(input.secret);
  const record = await repos.createToken({
    ownerId: input.ownerId,
    name,
    tokenHash,
    scopes: [...input.scopes],
  });
  return {
    id: record.id,
    name: record.name,
    scopes: record.scopes,
    tokenHash: record.tokenHash,
    token,
  };
}

export async function revokeMcpToken(
  repos: Pick<McpRepo, "findTokenById" | "revokeToken">,
  id: string,
  now: Date = new Date(),
): Promise<void> {
  const existing = await repos.findTokenById(id);
  if (!existing) {
    throw new Error(`MCP token not found: ${id}`);
  }
  if (existing.revokedAt !== null) {
    return;
  }
  await repos.revokeToken(id, now);
}
