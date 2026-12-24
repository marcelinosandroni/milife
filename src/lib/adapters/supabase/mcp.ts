import { randomUUID } from "node:crypto";
import type { Id } from "@/lib/domain/kernel";
import type {
  AuditEntry,
  McpRepo,
  McpToken,
  NewAuditEntry,
  NewMcpToken,
} from "@/lib/domain/ports";
import { type RepoClient, unwrap, unwrapList, unwrapMaybe } from "./errors";
import {
  type AuditLogRow,
  auditEntryFromRow,
  type McpTokenRow,
  mcpTokenFromRow,
} from "./mappers";

export class SupabaseMcpRepo implements McpRepo {
  constructor(private readonly client: RepoClient) {}

  async findTokenByHash(tokenHash: string): Promise<McpToken | null> {
    const result = await this.client
      .from("mcp_tokens")
      .select("*")
      .eq("token_hash", tokenHash)
      .is("revoked_at", null)
      .maybeSingle<McpTokenRow>();
    const row = unwrapMaybe(result, "mcp_tokens", "findTokenByHash");
    return row ? mcpTokenFromRow(row) : null;
  }

  async findTokenById(id: Id): Promise<McpToken | null> {
    const result = await this.client
      .from("mcp_tokens")
      .select("*")
      .eq("id", id)
      .maybeSingle<McpTokenRow>();
    const row = unwrapMaybe(result, "mcp_tokens", "findTokenById");
    return row ? mcpTokenFromRow(row) : null;
  }

  async listTokens(ownerId: Id): Promise<McpToken[]> {
    const result = await this.client
      .from("mcp_tokens")
      .select("*")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false })
      .overrideTypes<McpTokenRow[], { merge: false }>();
    return unwrapList(result, "mcp_tokens", "listTokens").map(mcpTokenFromRow);
  }

  async createToken(token: NewMcpToken): Promise<McpToken> {
    const result = await this.client
      .from("mcp_tokens")
      .insert({
        id: token.id ?? randomUUID(),
        owner_id: token.ownerId,
        name: token.name,
        token_hash: token.tokenHash,
        scopes: token.scopes,
      })
      .select("*")
      .single<McpTokenRow>();
    return mcpTokenFromRow(unwrap(result, "mcp_tokens", "createToken"));
  }

  async revokeToken(id: Id, now: Date): Promise<void> {
    const result = await this.client
      .from("mcp_tokens")
      .update({ revoked_at: now.toISOString() })
      .eq("id", id)
      .select("id")
      .single<{ id: Id }>();
    unwrap(result, "mcp_tokens", "revokeToken");
  }

  async touchToken(id: Id, now: Date): Promise<void> {
    const result = await this.client
      .from("mcp_tokens")
      .update({ last_used_at: now.toISOString() })
      .eq("id", id)
      .select("id")
      .single<{ id: Id }>();
    unwrap(result, "mcp_tokens", "touchToken");
  }

  async recordAudit(entry: NewAuditEntry): Promise<AuditEntry> {
    const result = await this.client
      .from("audit_log")
      .insert({
        owner_id: entry.ownerId,
        tool: entry.tool,
        params: entry.params ?? {},
        result: entry.result ?? {},
        result_summary: entry.resultSummary ?? {},
        token_id: entry.tokenId ?? null,
        idempotency_key: entry.idempotencyKey ?? null,
        request_hash: entry.requestHash ?? null,
        dry_run: entry.dryRun === true,
      })
      .select("*")
      .single<AuditLogRow>();
    return auditEntryFromRow(unwrap(result, "audit_log", "recordAudit"));
  }

  async findAuditByIdempotencyKey(
    tokenId: Id,
    idempotencyKey: string,
  ): Promise<AuditEntry | null> {
    const result = await this.client
      .from("audit_log")
      .select("*")
      .eq("token_id", tokenId)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle<AuditLogRow>();
    const row = unwrapMaybe(result, "audit_log", "findAuditByIdempotencyKey");
    return row ? auditEntryFromRow(row) : null;
  }

  async listRecentAudit(ownerId: Id, limit: number): Promise<AuditEntry[]> {
    const result = await this.client
      .from("audit_log")
      .select("*")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false })
      .limit(limit)
      .overrideTypes<AuditLogRow[], { merge: false }>();
    return unwrapList(result, "audit_log", "listRecentAudit").map(auditEntryFromRow);
  }
}
