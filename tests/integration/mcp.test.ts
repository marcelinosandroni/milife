import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSupabaseRepos } from "@/lib/adapters/supabase";
import { createMcpHandler } from "@/lib/mcp/server";
import { issueMcpToken, revokeMcpToken } from "@/lib/mcp/tokens";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

/**
 * Live MCP core against the `plataforma` project (`milife` schema): issues a
 * token through the same helper the CLI uses, drives the real Streamable HTTP
 * handler over the service-role Supabase adapters, and verifies `audit_log`.
 *
 * Skips when Supabase env is absent (fresh clone without .env.local).
 */
const hasEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
);

const SECRET = "integration-mcp-secret";

const initializeBody = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "vitest-mcp", version: "1.0.0" },
  },
};

const listToolsBody = { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} };

function mcpRequest(body: unknown, token?: string): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return new Request("http://localhost/api/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function setup() {
  const config = parseSupabaseEnv();
  const admin = createClient(
    config.NEXT_PUBLIC_SUPABASE_URL,
    config.SUPABASE_SERVICE_ROLE_KEY ?? "",
    {
      db: { schema: config.SUPABASE_DB_SCHEMA },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const email = `mcp-${randomUUID()}@milife.test`;
  const password = randomUUID();
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    throw new Error(`createUser failed: ${created.error?.message ?? "no user"}`);
  }
  const ownerId = created.data.user.id;
  const profile = await admin.from("profiles").insert({
    id: ownerId,
    display_name: "MCP Test",
    locale: "pt-BR",
    timezone: "America/Sao_Paulo",
  });
  if (profile.error) {
    throw new Error(`seed profile failed: ${profile.error.message}`);
  }
  const repos = createSupabaseRepos(admin);
  return { admin, repos, ownerId };
}

async function cleanup(ctx: Awaited<ReturnType<typeof setup>>) {
  await ctx.admin.from("audit_log").delete().eq("owner_id", ctx.ownerId);
  await ctx.admin.from("mcp_tokens").delete().eq("owner_id", ctx.ownerId);
  await ctx.admin.from("profiles").delete().eq("id", ctx.ownerId);
  await ctx.admin.auth.admin.deleteUser(ctx.ownerId);
}

describe.skipIf(!hasEnv)("mcp http core live", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  let handler: ReturnType<typeof createMcpHandler>;

  beforeAll(async () => {
    ctx = await setup();
    handler = createMcpHandler({ repos: ctx.repos.mcp, tokenSecret: SECRET });
  }, 30_000);

  afterAll(async () => {
    if (ctx) {
      await cleanup(ctx);
    }
  }, 30_000);

  it("rejects a request without Bearer with 401", async () => {
    const response = await handler(mcpRequest(initializeBody));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
  }, 30_000);

  it("authenticates a read token, serves tools/list, audits each call and rejects after revoke", async () => {
    const issued = await issueMcpToken(ctx.repos.mcp, {
      ownerId: ctx.ownerId,
      name: "integration-read",
      scopes: ["read"],
      secret: SECRET,
    });

    // Only the hash is stored — never the raw token.
    const stored = await ctx.admin
      .from("mcp_tokens")
      .select("*")
      .eq("id", issued.id)
      .single<{ token_hash: string; token: never; scopes: string[] }>();
    expect(stored.error).toBeNull();
    expect(stored.data?.token_hash).toBe(issued.tokenHash);
    expect(stored.data?.token_hash).not.toBe(issued.token);
    expect(issued.token).not.toBe(issued.tokenHash);

    const init = await handler(mcpRequest(initializeBody, issued.token));
    expect(init.status).toBe(200);
    const initJson = (await init.json()) as {
      result: { serverInfo: { name: string } };
    };
    expect(initJson.result.serverInfo.name).toBe("milife-mcp");

    const list = await handler(mcpRequest(listToolsBody, issued.token));
    expect(list.status).toBe(200);
    const listJson = (await list.json()) as {
      result: { tools: unknown[] };
    };
    expect(Array.isArray(listJson.result.tools)).toBe(true);

    const audits = await ctx.admin
      .from("audit_log")
      .select("*")
      .eq("owner_id", ctx.ownerId)
      .eq("token_id", issued.id)
      .order("created_at", { ascending: true });
    expect(audits.error).toBeNull();
    const rows = audits.data ?? [];
    expect(rows.map((row) => row.tool)).toEqual(["initialize", "tools/list"]);
    for (const row of rows) {
      const result = row.result as { outcome: string; durationMs: number };
      expect(result.outcome).toBe("ok");
      expect(typeof result.durationMs).toBe("number");
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
      expect(row.token_id).toBe(issued.id);
    }

    const touched = await ctx.admin
      .from("mcp_tokens")
      .select("last_used_at")
      .eq("id", issued.id)
      .single<{ last_used_at: string | null }>();
    expect(touched.data?.last_used_at).not.toBeNull();

    await revokeMcpToken(ctx.repos.mcp, issued.id);
    const revoked = await handler(mcpRequest(listToolsBody, issued.token));
    expect(revoked.status).toBe(401);
    expect(await ctx.repos.mcp.findTokenByHash(issued.tokenHash)).toBeNull();
  }, 30_000);
});
