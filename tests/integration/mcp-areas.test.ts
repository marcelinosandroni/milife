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
 * Live MCP area tools against `plataforma` (`milife` schema): `list_areas`
 * tree, `create_task` by `area_path`/`area_id`, `list_tasks area=` path
 * resolution, `capture #trabalho/bees`, dry_run, idempotency replay/409 and
 * cross-owner isolation (owner B cannot see or create in owner A's areas).
 *
 * Skips when Supabase env is absent (fresh clone without .env.local).
 */
const hasEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
);

const SECRET = "integration-mcp-areas-secret";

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
): Promise<{ status: number; payload: T; error?: { code: number; message: string } }> {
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
    error: body.error,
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
    const email = `mcp-areas-${label}-${randomUUID()}@milife.test`;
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
      display_name: `MCP Areas ${label}`,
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
  const beesA = await seedArea(repos, {
    ownerId: ownerA,
    slug: "bees",
    namePt: "BEES",
    parentId: trabalhoA.id,
    sort: 1,
  });
  const nttA = await seedArea(repos, {
    ownerId: ownerA,
    slug: "ntt",
    namePt: "NTT",
    parentId: trabalhoA.id,
    sort: 2,
  });
  const consultoriaA = await seedArea(repos, {
    ownerId: ownerA,
    slug: "consultoria",
    namePt: "Consultoria",
    sort: 2,
  });
  const beesConsultoriaA = await seedArea(repos, {
    ownerId: ownerA,
    slug: "bees",
    namePt: "BEES Consultoria",
    parentId: consultoriaA.id,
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
    beesId: beesA.id,
    nttId: nttA.id,
    consultoriaId: consultoriaA.id,
    beesConsultoriaId: beesConsultoriaA.id,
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
      // Child areas reference parents; delete leaves first.
      await ctx.admin.from(table).delete().eq("owner_id", ownerId);
    }
    await ctx.admin.from("profiles").delete().eq("id", ownerId);
    await ctx.admin.auth.admin.deleteUser(ownerId);
  }
}

interface AreaNode {
  id: string;
  slug: string;
  path: string;
  parent_id: string | null;
  counts: { activeTasks: number; completedTasks: number; incubatingIdeas: number };
  children: AreaNode[];
}

describe.skipIf(!hasEnv)("mcp areas and create_task live", () => {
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
        name: "integration-areas-a",
        scopes: ["read", "write"],
        secret: SECRET,
      })
    ).token;
    tokenB = (
      await issueMcpToken(ctx.repos.mcp, {
        ownerId: ctx.ownerB,
        name: "integration-areas-b",
        scopes: ["read", "write"],
        secret: SECRET,
      })
    ).token;
  }, 30_000);

  afterAll(async () => {
    if (ctx) await cleanup(ctx);
  }, 30_000);

  it("lists the owner's area tree with paths and hides the other owner", async () => {
    const treeA = await callTool<{ count: number; areas: AreaNode[] }>(
      handler,
      tokenA,
      "list_areas",
      {},
    );
    expect(treeA.payload.count).toBe(5);
    const trabalho = treeA.payload.areas.find((node) => node.slug === "trabalho");
    expect(trabalho).toMatchObject({
      id: ctx.trabalhoId,
      path: "trabalho",
      parent_id: null,
    });
    expect(trabalho?.children.map((child) => child.path)).toEqual([
      "trabalho/bees",
      "trabalho/ntt",
    ]);
    expect(trabalho?.children[0]).toMatchObject({
      id: ctx.beesId,
      parent_id: ctx.trabalhoId,
      counts: { activeTasks: 0, completedTasks: 0, incubatingIdeas: 0 },
    });
    expect(trabalho?.children[1]?.id).toBe(ctx.nttId);

    const treeB = await callTool<{ count: number; areas: AreaNode[] }>(
      handler,
      tokenB,
      "list_areas",
      {},
    );
    expect(treeB.payload.count).toBe(1);
    expect(treeB.payload.areas[0]).toMatchObject({
      id: ctx.areaBId,
      path: "trabalho",
      children: [],
    });
  }, 30_000);

  it("create_task by area_path appears in list_tasks filtered by the BEES id", async () => {
    const created = await callTool<{
      ok: boolean;
      taskId: string;
      areaId: string;
      status: string;
      energy: string;
    }>(handler, tokenA, "create_task", {
      title: "Subir relatório BEES",
      area_path: "trabalho/bees",
      energy: "alta",
      priority: "p1",
      due_on: "2026-12-24",
      idempotency_key: "areas-create-by-path",
    });
    expect(created.payload).toMatchObject({
      ok: true,
      areaId: ctx.beesId,
      status: "foco",
      energy: "alta",
    });

    const row = await ctx.admin
      .from("tasks")
      .select("id, title, area_id, status, priority, due_on, energy")
      .eq("id", created.payload.taskId)
      .single<{
        id: string;
        title: string;
        area_id: string | null;
        status: string;
        priority: string | null;
        due_on: string | null;
        energy: string;
      }>();
    expect(row.data).toMatchObject({
      id: created.payload.taskId,
      title: "Subir relatório BEES",
      area_id: ctx.beesId,
      status: "foco",
      priority: "p1",
      due_on: "2026-12-24",
      energy: "alta",
    });

    const listed = await callTool<{
      total: number;
      filters: { area: { id: string } | null };
      tasks: { id: string; title: string; areaId: string | null }[];
    }>(handler, tokenA, "list_tasks", { area: ctx.beesId });
    expect(listed.payload.filters.area?.id).toBe(ctx.beesId);
    expect(listed.payload.tasks.map((task) => task.id)).toContain(created.payload.taskId);

    const byPath = await callTool<{ tasks: { id: string }[] }>(
      handler,
      tokenA,
      "list_tasks",
      { area: "trabalho/bees" },
    );
    expect(byPath.payload.tasks.map((task) => task.id)).toContain(created.payload.taskId);
  }, 30_000);

  it("create_task by area_id works and dry_run does not persist", async () => {
    const created = await callTool<{ ok: boolean; taskId: string; areaId: string }>(
      handler,
      tokenA,
      "create_task",
      {
        title: "Fechar contrato NTT",
        area_id: ctx.nttId,
        idempotency_key: "areas-create-by-id",
      },
    );
    expect(created.payload).toMatchObject({ ok: true, areaId: ctx.nttId });
    const saved = await ctx.admin
      .from("tasks")
      .select("id, area_id, status")
      .eq("id", created.payload.taskId)
      .single<{ id: string; area_id: string | null; status: string }>();
    expect(saved.data).toMatchObject({
      id: created.payload.taskId,
      area_id: ctx.nttId,
      status: "pendente",
    });

    const dry = await callTool<{ ok: boolean; dryRun: boolean; taskId: string | null }>(
      handler,
      tokenA,
      "create_task",
      {
        title: "Não deve persistir",
        area_path: "trabalho/ntt",
        dry_run: true,
        idempotency_key: "areas-create-dry",
      },
    );
    expect(dry.payload).toMatchObject({ ok: true, dryRun: true, taskId: null });
    const dryRows = await ctx.admin
      .from("tasks")
      .select("id")
      .eq("owner_id", ctx.ownerA)
      .eq("title", "Não deve persistir");
    expect(dryRows.data ?? []).toHaveLength(0);

    const audits = await ctx.admin
      .from("audit_log")
      .select("id")
      .eq("owner_id", ctx.ownerA)
      .eq("idempotency_key", "areas-create-dry");
    expect(audits.data ?? []).toHaveLength(0);
  }, 30_000);

  it("replays create_task on the same key and answers 409 for a different payload", async () => {
    const args = {
      title: "Publicar release",
      area_path: "trabalho/ntt",
      idempotency_key: "areas-create-replay",
    };
    const first = await callTool<{ ok: boolean; taskId: string; replayed: boolean }>(
      handler,
      tokenA,
      "create_task",
      args,
    );
    expect(first.payload).toMatchObject({ ok: true, replayed: false });

    const retry = await callTool<{ ok: boolean; taskId: string; replayed: boolean }>(
      handler,
      tokenA,
      "create_task",
      args,
    );
    expect(retry.payload).toMatchObject({ ok: true, replayed: true });
    expect(retry.payload.taskId).toBe(first.payload.taskId);

    const rows = await ctx.admin
      .from("tasks")
      .select("id")
      .eq("owner_id", ctx.ownerA)
      .eq("title", "Publicar release");
    expect(rows.data ?? []).toHaveLength(1);

    const conflict = await callTool(handler, tokenA, "create_task", {
      title: "Outro título",
      area_path: "trabalho/ntt",
      idempotency_key: "areas-create-replay",
    });
    expect(conflict.status).toBe(409);
  }, 30_000);

  it("token B cannot see or create in owner A areas and gets a clear error", async () => {
    const foreignById = await callTool<{
      ok: boolean;
      error: { code: string; message: string };
    }>(handler, tokenB, "create_task", {
      title: "Invasão por id",
      area_id: ctx.beesId,
      idempotency_key: "areas-b-foreign-id",
    });
    expect(foreignById.payload).toMatchObject({
      ok: false,
      error: { code: "not_found", message: "area_not_found" },
    });

    const foreignByPath = await callTool<{
      ok: boolean;
      error: { code: string; message: string };
    }>(handler, tokenB, "create_task", {
      title: "Invasão por path",
      area_path: "trabalho/bees",
      idempotency_key: "areas-b-foreign-path",
    });
    expect(foreignByPath.payload).toMatchObject({
      ok: false,
      error: { code: "not_found", message: "area_not_found" },
    });

    const listed = await callTool<unknown>(handler, tokenB, "list_tasks", {
      area: ctx.beesId,
    });
    expect(listed.error?.message).toContain(`Unknown area: ${ctx.beesId}`);

    const noLeak = await ctx.admin.from("tasks").select("id").eq("owner_id", ctx.ownerB);
    expect(noLeak.data ?? []).toHaveLength(0);
  }, 30_000);

  it("capture #trabalho/bees links the inbox item to BEES", async () => {
    const captured = await callTool<{
      ok: boolean;
      inboxItemId: string;
      areaId: string | null;
    }>(handler, tokenA, "capture", {
      text: "Subir relatório #trabalho/bees !alta /hoje",
      idempotency_key: "areas-capture-path",
    });
    expect(captured.payload).toMatchObject({ ok: true, areaId: ctx.beesId });
    const item = await ctx.admin
      .from("inbox_items")
      .select("id, raw_text, area_id")
      .eq("id", captured.payload.inboxItemId)
      .single<{ id: string; raw_text: string; area_id: string | null }>();
    expect(item.data).toMatchObject({
      id: captured.payload.inboxItemId,
      raw_text: "Subir relatório #trabalho/bees !alta /hoje",
      area_id: ctx.beesId,
    });
  }, 30_000);

  it("ambiguous bare slug errors listing matching paths for list_tasks and create_task", async () => {
    const listed = await callTool<unknown>(handler, tokenA, "list_tasks", {
      area: "bees",
    });
    expect(listed.error?.message).toContain("Ambiguous area 'bees'");
    expect(listed.error?.message).toContain("consultoria/bees");
    expect(listed.error?.message).toContain("trabalho/bees");

    const created = await callTool<{
      ok: boolean;
      error: { code: string; message: string };
    }>(handler, tokenA, "create_task", {
      title: "Slug ambíguo",
      area_path: "bees",
      idempotency_key: "areas-create-ambiguous",
    });
    expect(created.payload).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    expect(created.payload.error.message).toContain("consultoria/bees");
    expect(created.payload.error.message).toContain("trabalho/bees");

    const fullPath = await callTool<{ ok: boolean; areaId: string }>(
      handler,
      tokenA,
      "create_task",
      {
        title: "Slug resolvido pelo caminho completo",
        area_path: "consultoria/bees",
        idempotency_key: "areas-create-consultoria",
      },
    );
    expect(fullPath.payload).toMatchObject({
      ok: true,
      areaId: ctx.beesConsultoriaId,
    });
    expect(ctx.consultoriaId).toBeTruthy();
  }, 30_000);
});
