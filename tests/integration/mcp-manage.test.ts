import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSupabaseRepos } from "@/lib/adapters/supabase";
import { hashMcpToken } from "@/lib/mcp/token";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

/**
 * Live check of the new `McpRepo.listTokens` / `listRecentAudit` adapter
 * methods against the `milife` schema: owner scoping, ordering, and revoke
 * visibility. Skips when Supabase env is absent.
 */
const hasEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
);

const SECRET = "integration-manage-secret";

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
  const email = `mcp-manage-${randomUUID()}@milife.test`;
  const created = await admin.auth.admin.createUser({
    email,
    password: randomUUID(),
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    throw new Error(`createUser failed: ${created.error?.message ?? "no user"}`);
  }
  const ownerId = created.data.user.id;
  const profile = await admin.from("profiles").insert({
    id: ownerId,
    display_name: "MCP Manage Test",
    locale: "pt-BR",
    timezone: "America/Sao_Paulo",
  });
  if (profile.error) {
    throw new Error(`seed profile failed: ${profile.error.message}`);
  }
  return { admin, repos: createSupabaseRepos(admin), ownerId };
}

async function cleanup(ctx: Awaited<ReturnType<typeof setup>>) {
  await ctx.admin.from("audit_log").delete().eq("owner_id", ctx.ownerId);
  await ctx.admin.from("mcp_tokens").delete().eq("owner_id", ctx.ownerId);
  await ctx.admin.from("profiles").delete().eq("id", ctx.ownerId);
  await ctx.admin.auth.admin.deleteUser(ctx.ownerId);
}

describe.skipIf(!hasEnv)("mcp management adapters live", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;

  beforeAll(async () => {
    ctx = await setup();
  }, 30_000);

  afterAll(async () => {
    if (ctx) await cleanup(ctx);
  }, 30_000);

  it("lists tokens scoped by owner, audits newest-first and reflects revocation", async () => {
    const first = await ctx.repos.mcp.createToken({
      ownerId: ctx.ownerId,
      name: "manage-first",
      tokenHash: hashMcpToken(`mlf_${randomUUID()}`, SECRET),
      scopes: ["read"],
    });
    const second = await ctx.repos.mcp.createToken({
      ownerId: ctx.ownerId,
      name: "manage-second",
      tokenHash: hashMcpToken(`mlf_${randomUUID()}`, SECRET),
      scopes: ["read", "write"],
    });

    const listed = await ctx.repos.mcp.listTokens(ctx.ownerId);
    expect(listed.map((token) => token.id)).toEqual(
      expect.arrayContaining([first.id, second.id]),
    );
    expect(listed.every((token) => token.ownerId === ctx.ownerId)).toBe(true);

    const otherOwner = await ctx.repos.mcp.listTokens(randomUUID());
    expect(otherOwner).toEqual([]);

    await ctx.repos.mcp.revokeToken(first.id, new Date());
    const afterRevoke = await ctx.repos.mcp.listTokens(ctx.ownerId);
    expect(afterRevoke.find((token) => token.id === first.id)?.revokedAt).not.toBeNull();
    expect(afterRevoke.find((token) => token.id === second.id)?.revokedAt).toBeNull();

    const auditA = await ctx.repos.mcp.recordAudit({
      ownerId: ctx.ownerId,
      tool: "list_tasks",
      tokenId: second.id,
    });
    const auditB = await ctx.repos.mcp.recordAudit({
      ownerId: ctx.ownerId,
      tool: "list_ideas",
      tokenId: second.id,
    });
    const recent = await ctx.repos.mcp.listRecentAudit(ctx.ownerId, 10);
    expect(recent[0]?.id).toBe(auditB.id);
    expect(recent[1]?.id).toBe(auditA.id);
    expect(await ctx.repos.mcp.listRecentAudit(randomUUID(), 10)).toEqual([]);
  }, 30_000);
});
