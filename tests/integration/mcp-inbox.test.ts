import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSupabaseRepos } from "@/lib/adapters/supabase";
import { createArea } from "@/lib/domain/areas";
import { createMcpHandler } from "@/lib/mcp/server";
import { issueMcpToken } from "@/lib/mcp/tokens";
import { createMcpReadTools } from "@/lib/mcp/tools";
import { createWriteTools } from "@/lib/mcp/write-tools";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

/**
 * Live MCP inbox tools against `plataforma` (`milife` schema): `list_inbox`
 * (status filter / pagination / owner scope) and `triage_inbox` (task with
 * area_path override, idea, archive, dry_run, idempotency replay/409,
 * already-triaged domain error, cross-owner isolation).
 *
 * Skips when Supabase env is absent (fresh clone without .env.local).
 */
const hasEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
);

const SECRET = "integration-mcp-inbox-secret";

function mcpRequest(body: unknown, token?: string): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request("http://localhost/api/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function callTool<T = Record<string, unknown>>(
  handler: ReturnType<typeof createMcpHandler>,
  token: string,
  name: string,
  args: Record<string, unknown>,
): Promise<{ status: number; payload: T }> {
  const response = await handler(
    mcpRequest(
      {
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: { name, arguments: args },
      },
      token,
    ),
  );
  const body = (await response.json()) as {
    result?: { content: { type: string; text: string }[] };
    error?: { code: number; message: string };
  };
  const text = body.result?.content[0]?.text;
  return {
    status: response.status,
    payload: (text ? JSON.parse(text) : {}) as T,
  };
}

async function seedArea(
  repos: ReturnType<typeof createSupabaseRepos>,
  input: {
    ownerId: string;
    slug: string;
    namePt: string;
    parentId?: string | null;
    sort?: number;
  },
) {
  const existing = await repos.areas.list(input.ownerId);
  const result = createArea(
    {
      id: randomUUID(),
      ownerId: input.ownerId,
      parentId: input.parentId ?? null,
      slug: input.slug,
      namePt: input.namePt,
      nameEn: input.namePt,
      intentionPt: `Intenção ${input.namePt}`,
      intentionEn: `Intention ${input.namePt}`,
      ...(input.sort !== undefined ? { sort: input.sort } : {}),
    },
    existing,
  );
  if (!result.ok) throw new Error(`seed area failed: ${JSON.stringify(result.error)}`);
  await repos.areas.create(result.value);
  return result.value;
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
  const repos = createSupabaseRepos(admin);

  async function createOwner(label: string): Promise<string> {
    const email = `mcp-inbox-${label}-${randomUUID()}@milife.test`;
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
      display_name: `MCP Inbox ${label}`,
      locale: "pt-BR",
      timezone: "America/Sao_Paulo",
    });
    if (profile.error) throw new Error(`seed profile failed: ${profile.error.message}`);
    return ownerId;
  }

  const ownerA = await createOwner("a");
  const ownerB = await createOwner("b");
  const trabalhoA = await seedArea(repos, {
    ownerId: ownerA,
    slug: "trabalho",
    namePt: "Trabalho",
    sort: 1,
  });
  const nttA = await seedArea(repos, {
    ownerId: ownerA,
    slug: "ntt",
    namePt: "NTT",
    parentId: trabalhoA.id,
    sort: 1,
  });
  const areaB = await seedArea(repos, {
    ownerId: ownerB,
    slug: "trabalho",
    namePt: "Trabalho B",
    sort: 1,
  });

  return {
    admin,
    repos,
    ownerA,
    ownerB,
    trabalhoId: trabalhoA.id,
    nttId: nttA.id,
    areaBId: areaB.id,
  };
}

async function cleanup(ctx: Awaited<ReturnType<typeof setup>>) {
  const tables = [
    "audit_log",
    "mcp_tokens",
    "achievements",
    "xp_events",
    "ideas",
    "inbox_items",
    "tasks",
    "areas",
  ];
  for (const ownerId of [ctx.ownerA, ctx.ownerB]) {
    for (const table of tables) {
      await ctx.admin.from(table).delete().eq("owner_id", ownerId);
    }
    await ctx.admin.from("profiles").delete().eq("id", ownerId);
    await ctx.admin.auth.admin.deleteUser(ownerId);
  }
}

interface InboxRow {
  id: string;
  rawText: string;
  areaId: string | null;
  areaSlug: string | null;
  status: string;
  triagedKind: string | null;
  triagedId: string | null;
  triagedAt: string | null;
}

describe.skipIf(!hasEnv)("mcp inbox list and triage live", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  let handler: ReturnType<typeof createMcpHandler>;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    ctx = await setup();
    handler = createMcpHandler({
      repos: ctx.repos.mcp,
      tokenSecret: SECRET,
      tools: [
        ...createMcpReadTools({ repos: ctx.repos }),
        ...createWriteTools({ repos: ctx.repos }),
      ],
    });
    tokenA = (
      await issueMcpToken(ctx.repos.mcp, {
        ownerId: ctx.ownerA,
        name: "integration-inbox-a",
        scopes: ["read", "write"],
        secret: SECRET,
      })
    ).token;
    tokenB = (
      await issueMcpToken(ctx.repos.mcp, {
        ownerId: ctx.ownerB,
        name: "integration-inbox-b",
        scopes: ["read", "write"],
        secret: SECRET,
      })
    ).token;
  }, 30_000);

  afterAll(async () => {
    if (ctx) await cleanup(ctx);
  }, 30_000);

  it("capture → list_inbox pending → dry_run → triage task by area_path → list_tasks and triaged_at", async () => {
    const captured = await callTool<{ ok: boolean; inboxItemId: string }>(
      handler,
      tokenA,
      "capture",
      { text: "Fechar contrato NTT", idempotency_key: "inbox-capture-1" },
    );
    expect(captured.payload.ok).toBe(true);
    const itemId = captured.payload.inboxItemId;

    const pending = await callTool<{ total: number; items: InboxRow[] }>(
      handler,
      tokenA,
      "list_inbox",
      { status: "pending" },
    );
    expect(pending.payload.items.map((item) => item.id)).toContain(itemId);
    expect(pending.payload.items.find((item) => item.id === itemId)).toMatchObject({
      rawText: "Fechar contrato NTT",
      areaId: null,
      status: "pending",
      triagedAt: null,
    });

    const dry = await callTool<{
      ok: boolean;
      dryRun: boolean;
      createdId: string | null;
      areaId: string;
      status: string;
      xp: number;
    }>(handler, tokenA, "triage_inbox", {
      inbox_item_id: itemId,
      target: "task",
      area_path: "trabalho/ntt",
      dry_run: true,
      idempotency_key: "inbox-triage-1",
    });
    expect(dry.payload).toMatchObject({
      ok: true,
      dryRun: true,
      createdId: null,
      areaId: ctx.nttId,
      status: "triaged",
      xp: 0,
    });
    const afterDry = await ctx.admin
      .from("inbox_items")
      .select("id, status, triaged_at")
      .eq("id", itemId)
      .single<{ id: string; status: string; triaged_at: string | null }>();
    expect(afterDry.data).toMatchObject({
      id: itemId,
      status: "pending",
      triaged_at: null,
    });
    const dryTasks = await ctx.admin
      .from("tasks")
      .select("id")
      .eq("owner_id", ctx.ownerA)
      .eq("title", "Fechar contrato NTT");
    expect(dryTasks.data ?? []).toHaveLength(0);

    const triaged = await callTool<{
      ok: boolean;
      replayed: boolean;
      createdId: string;
      areaId: string;
      status: string;
      triagedKind: string;
      xp: number;
    }>(handler, tokenA, "triage_inbox", {
      inbox_item_id: itemId,
      target: "task",
      area_path: "trabalho/ntt",
      priority: "p1",
      idempotency_key: "inbox-triage-1",
    });
    expect(triaged.payload).toMatchObject({
      ok: true,
      replayed: false,
      areaId: ctx.nttId,
      status: "triaged",
      triagedKind: "task",
      xp: 2,
    });
    expect(triaged.payload.createdId).toBeTruthy();

    const taskRow = await ctx.admin
      .from("tasks")
      .select("id, title, area_id, status, priority")
      .eq("id", triaged.payload.createdId)
      .single<{
        id: string;
        title: string;
        area_id: string | null;
        status: string;
        priority: string | null;
      }>();
    expect(taskRow.data).toMatchObject({
      id: triaged.payload.createdId,
      title: "Fechar contrato NTT",
      area_id: ctx.nttId,
      priority: "p1",
    });

    const listedTasks = await callTool<{ tasks: { id: string }[] }>(
      handler,
      tokenA,
      "list_tasks",
      { area: "trabalho/ntt" },
    );
    expect(listedTasks.payload.tasks.map((task) => task.id)).toContain(
      triaged.payload.createdId,
    );

    const triagedList = await callTool<{ items: InboxRow[] }>(
      handler,
      tokenA,
      "list_inbox",
      { status: "triaged" },
    );
    const triagedItem = triagedList.payload.items.find((item) => item.id === itemId);
    expect(triagedItem).toMatchObject({
      status: "triaged",
      triagedKind: "task",
      triagedId: triaged.payload.createdId,
      areaSlug: null,
    });
    expect(triagedItem?.triagedAt).toBeTruthy();
    const pendingAfter = await callTool<{ items: InboxRow[] }>(
      handler,
      tokenA,
      "list_inbox",
      { status: "pending" },
    );
    expect(pendingAfter.payload.items.some((item) => item.id === itemId)).toBe(false);

    const xpRows = await ctx.admin
      .from("xp_events")
      .select("kind, points")
      .eq("owner_id", ctx.ownerA)
      .eq("kind", "triage");
    expect(xpRows.data ?? []).toHaveLength(1);
    expect(xpRows.data?.[0]).toMatchObject({ kind: "triage", points: 2 });

    const retriage = await callTool<{
      ok: boolean;
      error: { code: string; message: string };
    }>(handler, tokenA, "triage_inbox", {
      inbox_item_id: itemId,
      target: "archive",
      idempotency_key: "inbox-triage-again",
    });
    expect(retriage.payload).toMatchObject({
      ok: false,
      error: { code: "domain_error", message: "inbox_item_not_pending" },
    });
    const taskCount = await ctx.admin
      .from("tasks")
      .select("id")
      .eq("owner_id", ctx.ownerA)
      .eq("title", "Fechar contrato NTT");
    expect(taskCount.data ?? []).toHaveLength(1);
  }, 60_000);

  it("replays triage_inbox on the same key and answers 409 for a different payload", async () => {
    const captured = await callTool<{ ok: boolean; inboxItemId: string }>(
      handler,
      tokenA,
      "capture",
      { text: "Ideia para incubar", idempotency_key: "inbox-capture-2" },
    );
    const itemId = captured.payload.inboxItemId;
    const args = {
      inbox_item_id: itemId,
      target: "idea",
      idempotency_key: "inbox-triage-idea",
    };

    const first = await callTool<{ ok: boolean; createdId: string; replayed: boolean }>(
      handler,
      tokenA,
      "triage_inbox",
      args,
    );
    expect(first.payload).toMatchObject({ ok: true, replayed: false });
    const retry = await callTool<{ ok: boolean; createdId: string; replayed: boolean }>(
      handler,
      tokenA,
      "triage_inbox",
      args,
    );
    expect(retry.payload).toMatchObject({ ok: true, replayed: true });
    expect(retry.payload.createdId).toBe(first.payload.createdId);

    const conflict = await callTool(handler, tokenA, "triage_inbox", {
      inbox_item_id: itemId,
      target: "archive",
      idempotency_key: "inbox-triage-idea",
    });
    expect(conflict.status).toBe(409);

    const ideas = await ctx.admin
      .from("ideas")
      .select("id, title, status, area_id")
      .eq("owner_id", ctx.ownerA)
      .eq("title", "Ideia para incubar");
    expect(ideas.data ?? []).toHaveLength(1);
    expect(ideas.data?.[0]).toMatchObject({
      id: first.payload.createdId,
      title: "Ideia para incubar",
      status: "incubating",
      area_id: null,
    });
    const audits = await ctx.admin
      .from("audit_log")
      .select("id")
      .eq("owner_id", ctx.ownerA)
      .eq("idempotency_key", "inbox-triage-idea");
    expect(audits.data ?? []).toHaveLength(1);
  }, 60_000);

  it("token B lists only its own inbox and cannot triage A's item", async () => {
    const captured = await callTool<{ ok: boolean; inboxItemId: string }>(
      handler,
      tokenA,
      "capture",
      { text: "Item privado de A", idempotency_key: "inbox-capture-3" },
    );
    const itemA = captured.payload.inboxItemId;

    const listB = await callTool<{ total: number; items: InboxRow[] }>(
      handler,
      tokenB,
      "list_inbox",
      {},
    );
    expect(listB.payload.items.map((item) => item.id)).not.toContain(itemA);
    expect(listB.payload.items.every((item) => item.id !== itemA)).toBe(true);

    const triageB = await callTool<{
      ok: boolean;
      error: { code: string; message: string };
    }>(handler, tokenB, "triage_inbox", {
      inbox_item_id: itemA,
      target: "task",
      area_id: ctx.areaBId,
      idempotency_key: "inbox-triage-b-on-a",
    });
    expect(triageB.payload).toMatchObject({
      ok: false,
      error: { code: "not_found", message: "inbox_item_not_found" },
    });

    const itemRow = await ctx.admin
      .from("inbox_items")
      .select("status, triaged_at")
      .eq("id", itemA)
      .single<{ status: string; triaged_at: string | null }>();
    expect(itemRow.data).toMatchObject({ status: "pending", triaged_at: null });
    const tasksB = await ctx.admin.from("tasks").select("id").eq("owner_id", ctx.ownerB);
    expect(tasksB.data ?? []).toHaveLength(0);

    const ownB = await callTool<{ ok: boolean; inboxItemId: string }>(
      handler,
      tokenB,
      "capture",
      { text: "Item de B", idempotency_key: "inbox-capture-b" },
    );
    const triageOwnB = await callTool<{ ok: boolean; createdId: string; areaId: string }>(
      handler,
      tokenB,
      "triage_inbox",
      {
        inbox_item_id: ownB.payload.inboxItemId,
        target: "task",
        area_path: "trabalho",
        idempotency_key: "inbox-triage-own-b",
      },
    );
    expect(triageOwnB.payload).toMatchObject({ ok: true, areaId: ctx.areaBId });
  }, 60_000);
});
