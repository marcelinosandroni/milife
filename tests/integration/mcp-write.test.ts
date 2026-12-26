import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSupabaseRepos } from "@/lib/adapters/supabase";
import { createArea } from "@/lib/domain/areas";
import { createTask } from "@/lib/domain/tasks";
import { createMcpHandler } from "@/lib/mcp/server";
import { issueMcpToken } from "@/lib/mcp/tokens";
import { createWriteTools } from "@/lib/mcp/write-tools";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

/**
 * Live MCP write tools against the `plataforma` project (`milife` schema):
 * scope write, real ids, retry with the same idempotency_key, dry_run not
 * persisting, and `audit_log` rows keyed by idempotency_key.
 *
 * Skips when Supabase env is absent (fresh clone without .env.local).
 */
const hasEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
);

const SECRET = "integration-mcp-write-secret";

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
  const email = `mcp-write-${randomUUID()}@milife.test`;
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
    display_name: "MCP Write Test",
    locale: "pt-BR",
    timezone: "America/Sao_Paulo",
  });
  if (profile.error) {
    throw new Error(`seed profile failed: ${profile.error.message}`);
  }

  const repos = createSupabaseRepos(admin);
  const area = createArea({
    id: randomUUID(),
    ownerId,
    slug: "estudos",
    namePt: "Estudos",
    nameEn: "Studies",
    intentionPt: "Aprender",
    intentionEn: "Learn",
  });
  if (!area.ok) throw new Error("seed area failed");
  await repos.areas.create(area.value);

  const task = createTask(
    {
      id: randomUUID(),
      ownerId,
      title: "Revisar SQL",
      priority: "p1",
      areaId: area.value.id,
    },
    new Date(),
  );
  if (!task.ok) throw new Error("seed task failed");
  await repos.tasks.create(task.value);

  return { admin, repos, ownerId, areaId: area.value.id, taskId: task.value.id };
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
  for (const table of tables) {
    await ctx.admin.from(table).delete().eq("owner_id", ctx.ownerId);
  }
  await ctx.admin.from("profiles").delete().eq("id", ctx.ownerId);
  await ctx.admin.auth.admin.deleteUser(ctx.ownerId);
}

describe.skipIf(!hasEnv)("mcp write tools live", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  let handler: ReturnType<typeof createMcpHandler>;
  let writeToken: string;
  let writeTokenId: string;
  let readToken: string;

  beforeAll(async () => {
    ctx = await setup();
    handler = createMcpHandler({
      repos: ctx.repos.mcp,
      tokenSecret: SECRET,
      tools: createWriteTools({ repos: ctx.repos }),
    });
    const write = await issueMcpToken(ctx.repos.mcp, {
      ownerId: ctx.ownerId,
      name: "integration-write",
      scopes: ["read", "write"],
      secret: SECRET,
    });
    writeToken = write.token;
    writeTokenId = write.id;
    const read = await issueMcpToken(ctx.repos.mcp, {
      ownerId: ctx.ownerId,
      name: "integration-read",
      scopes: ["read"],
      secret: SECRET,
    });
    readToken = read.token;
  }, 30_000);

  afterAll(async () => {
    if (ctx) {
      await cleanup(ctx);
    }
  }, 30_000);

  it("forbids capture for a read-only token (403) and persists nothing", async () => {
    const denied = await callTool(handler, readToken, "capture", {
      text: "Sem permissao",
      idempotency_key: "read-denied",
    });
    expect(denied.status).toBe(403);
    expect(denied.error?.message).toContain('scope "write"');

    const inbox = await ctx.admin
      .from("inbox_items")
      .select("id")
      .eq("owner_id", ctx.ownerId);
    expect(inbox.data ?? []).toHaveLength(0);
  }, 30_000);

  it("captures with dry_run not persisting, then persists, replays the retry and audits the key", async () => {
    const dry = await callTool<{
      ok: boolean;
      dryRun: boolean;
      inboxItemId: string | null;
      areaId: string | null;
    }>(handler, writeToken, "capture", {
      text: "Estudar SQL #estudos !alta /hoje",
      idempotency_key: "live-cap-1",
      dry_run: true,
    });
    expect(dry.payload).toMatchObject({
      ok: true,
      dryRun: true,
      inboxItemId: null,
      areaId: ctx.areaId,
    });
    const afterDry = await ctx.admin
      .from("inbox_items")
      .select("id")
      .eq("owner_id", ctx.ownerId);
    expect(afterDry.data ?? []).toHaveLength(0);

    const real = await callTool<{
      ok: boolean;
      inboxItemId: string;
      xp: number;
      replayed: boolean;
    }>(handler, writeToken, "capture", {
      text: "Estudar SQL #estudos !alta /hoje",
      idempotency_key: "live-cap-1",
    });
    expect(real.payload).toMatchObject({ ok: true, xp: 1, replayed: false });
    expect(real.payload.inboxItemId).toMatch(/^[0-9a-f-]{36}$/);

    const stored = await ctx.admin
      .from("inbox_items")
      .select("id, raw_text, area_id, status")
      .eq("id", real.payload.inboxItemId)
      .single<{ id: string; raw_text: string; area_id: string | null; status: string }>();
    expect(stored.error).toBeNull();
    expect(stored.data).toMatchObject({
      raw_text: "Estudar SQL #estudos !alta /hoje",
      area_id: ctx.areaId,
      status: "pending",
    });

    const retry = await callTool<{
      ok: boolean;
      inboxItemId: string;
      replayed: boolean;
    }>(handler, writeToken, "capture", {
      text: "Estudar SQL #estudos !alta /hoje",
      idempotency_key: "live-cap-1",
    });
    expect(retry.payload).toMatchObject({
      ok: true,
      inboxItemId: real.payload.inboxItemId,
      replayed: true,
    });

    const inbox = await ctx.admin
      .from("inbox_items")
      .select("id")
      .eq("owner_id", ctx.ownerId);
    expect(inbox.data ?? []).toHaveLength(1);

    const xp = await ctx.admin
      .from("xp_events")
      .select("kind, points, ref_id")
      .eq("owner_id", ctx.ownerId);
    expect(xp.data ?? []).toHaveLength(1);
    expect(xp.data?.[0]).toMatchObject({
      kind: "capture",
      points: 1,
      ref_id: real.payload.inboxItemId,
    });

    const audit = await ctx.admin
      .from("audit_log")
      .select(
        "tool, token_id, idempotency_key, request_hash, dry_run, result, result_summary",
      )
      .eq("owner_id", ctx.ownerId)
      .eq("idempotency_key", "live-cap-1");
    expect(audit.error).toBeNull();
    expect(audit.data ?? []).toHaveLength(1);
    expect(audit.data?.[0]).toMatchObject({
      tool: "tools/call:capture",
      token_id: writeTokenId,
      idempotency_key: "live-cap-1",
      dry_run: false,
    });
    expect(audit.data?.[0]?.request_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(audit.data?.[0]?.result_summary).toMatchObject({
      ok: true,
      dryRun: false,
      inboxItemId: real.payload.inboxItemId,
    });
    const result = audit.data?.[0]?.result as {
      outcome: string;
      response: { inboxItemId: string };
    };
    expect(result.outcome).toBe("ok");
    expect(result.response.inboxItemId).toBe(real.payload.inboxItemId);

    const dryAudit = await ctx.admin
      .from("audit_log")
      .select("idempotency_key, dry_run, result_summary, result")
      .eq("owner_id", ctx.ownerId)
      .eq("tool", "tools/call:capture")
      .eq("dry_run", true);
    expect(dryAudit.error).toBeNull();
    expect(dryAudit.data ?? []).toHaveLength(1);
    expect(dryAudit.data?.[0]).toMatchObject({
      idempotency_key: null,
      dry_run: true,
      result_summary: { ok: true, dryRun: true, inboxItemId: null },
    });
    const dryResult = dryAudit.data?.[0]?.result as { status?: number } | undefined;
    expect(dryResult?.status).toBe(200);
  }, 30_000);

  it("rejects the same idempotency_key with a different payload (409) without side effects", async () => {
    const first = await callTool<{ ok: boolean; ideaId: string }>(
      handler,
      writeToken,
      "create_idea",
      { title: "Ideia original", idempotency_key: "live-conflict-1" },
    );
    expect(first.status).toBe(200);
    expect(first.payload.ok).toBe(true);

    const conflict = await callTool(handler, writeToken, "create_idea", {
      title: "Ideia DIFERENTE",
      idempotency_key: "live-conflict-1",
    });
    expect(conflict.status).toBe(409);
    expect(conflict.error?.code).toBe(-32009);
    expect(conflict.error?.message).toContain("live-conflict-1");

    const ideas = await ctx.admin
      .from("ideas")
      .select("id, title")
      .eq("owner_id", ctx.ownerId);
    expect(ideas.data ?? []).toHaveLength(1);
    expect(ideas.data?.[0]).toMatchObject({ title: "Ideia original" });

    const keyed = await ctx.admin
      .from("audit_log")
      .select("request_hash, dry_run")
      .eq("owner_id", ctx.ownerId)
      .eq("idempotency_key", "live-conflict-1");
    expect(keyed.data ?? []).toHaveLength(1);
    expect(keyed.data?.[0]?.request_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(keyed.data?.[0]?.dry_run).toBe(false);

    // Later cases assert a clean `ideas` table for this owner.
    await ctx.admin.from("ideas").delete().eq("owner_id", ctx.ownerId);
  }, 30_000);

  it("completes a task with dry_run, awards XP and does not duplicate on retry", async () => {
    const dry = await callTool<{
      ok: boolean;
      dryRun: boolean;
      status: string;
      xp: number;
      wouldAwardXp: number;
    }>(handler, writeToken, "complete_task", {
      task_id: ctx.taskId,
      idempotency_key: "live-done-1",
      dry_run: true,
    });
    expect(dry.payload).toMatchObject({
      ok: true,
      dryRun: true,
      status: "concluida",
      xp: 0,
      wouldAwardXp: 15,
    });

    const before = await ctx.admin
      .from("tasks")
      .select("status, completed_at")
      .eq("id", ctx.taskId)
      .single<{ status: string; completed_at: string | null }>();
    expect(before.data).toMatchObject({ status: "foco", completed_at: null });

    const real = await callTool<{
      ok: boolean;
      taskId: string;
      status: string;
      xp: number;
      replayed: boolean;
    }>(handler, writeToken, "complete_task", {
      task_id: ctx.taskId,
      idempotency_key: "live-done-1",
    });
    expect(real.payload).toMatchObject({
      ok: true,
      taskId: ctx.taskId,
      status: "concluida",
      xp: 15,
      replayed: false,
    });

    const after = await ctx.admin
      .from("tasks")
      .select("status, completed_at")
      .eq("id", ctx.taskId)
      .single<{ status: string; completed_at: string | null }>();
    expect(after.data?.status).toBe("concluida");
    expect(after.data?.completed_at).not.toBeNull();

    const retry = await callTool<{ ok: boolean; replayed: boolean; xp: number }>(
      handler,
      writeToken,
      "complete_task",
      { task_id: ctx.taskId, idempotency_key: "live-done-1" },
    );
    expect(retry.payload).toMatchObject({ ok: true, replayed: true, xp: 15 });

    const completionXp = await ctx.admin
      .from("xp_events")
      .select("kind, points")
      .eq("owner_id", ctx.ownerId)
      .eq("kind", "task_completed");
    expect(completionXp.data ?? []).toHaveLength(1);
    expect(completionXp.data?.[0]).toMatchObject({ points: 15 });

    const audit = await ctx.admin
      .from("audit_log")
      .select("tool, idempotency_key")
      .eq("owner_id", ctx.ownerId)
      .eq("idempotency_key", "live-done-1");
    expect(audit.data ?? []).toHaveLength(1);
    expect(audit.data?.[0]?.tool).toBe("tools/call:complete_task");
  }, 30_000);

  it("creates an idea with dry_run, then persists and replays the retry", async () => {
    const dry = await callTool<{ ok: boolean; dryRun: boolean; ideaId: string | null }>(
      handler,
      writeToken,
      "create_idea",
      {
        title: "App de notas por voz",
        body: "Transcreve e organiza",
        area_slug: "estudos",
        kind: "produto",
        idempotency_key: "live-idea-1",
        dry_run: true,
      },
    );
    expect(dry.payload).toMatchObject({ ok: true, dryRun: true, ideaId: null });
    const afterDry = await ctx.admin
      .from("ideas")
      .select("id")
      .eq("owner_id", ctx.ownerId);
    expect(afterDry.data ?? []).toHaveLength(0);

    const real = await callTool<{
      ok: boolean;
      ideaId: string;
      title: string;
      status: string;
      replayed: boolean;
    }>(handler, writeToken, "create_idea", {
      title: "App de notas por voz",
      body: "Transcreve e organiza",
      area_slug: "estudos",
      kind: "produto",
      idempotency_key: "live-idea-1",
    });
    expect(real.payload).toMatchObject({
      ok: true,
      title: "App de notas por voz",
      status: "incubating",
      replayed: false,
    });
    expect(real.payload.ideaId).toMatch(/^[0-9a-f-]{36}$/);

    const retry = await callTool<{ ok: boolean; ideaId: string; replayed: boolean }>(
      handler,
      writeToken,
      "create_idea",
      {
        title: "App de notas por voz",
        body: "Transcreve e organiza",
        area_slug: "estudos",
        kind: "produto",
        idempotency_key: "live-idea-1",
      },
    );
    expect(retry.payload).toMatchObject({
      ok: true,
      ideaId: real.payload.ideaId,
      replayed: true,
    });

    const ideas = await ctx.admin
      .from("ideas")
      .select("id, title, body, area_id, kind, status")
      .eq("owner_id", ctx.ownerId);
    expect(ideas.data ?? []).toHaveLength(1);
    expect(ideas.data?.[0]).toMatchObject({
      id: real.payload.ideaId,
      title: "App de notas por voz",
      body: "Transcreve e organiza",
      area_id: ctx.areaId,
      kind: "produto",
      status: "incubating",
    });

    const audit = await ctx.admin
      .from("audit_log")
      .select("tool, idempotency_key")
      .eq("owner_id", ctx.ownerId)
      .eq("idempotency_key", "live-idea-1");
    expect(audit.data ?? []).toHaveLength(1);
    expect(audit.data?.[0]?.tool).toBe("tools/call:create_idea");
  }, 30_000);

  it("update_task edits and clears fields in the DB, honoring dry_run and idempotency", async () => {
    const created = await callTool<{ ok: boolean; taskId: string }>(
      handler,
      writeToken,
      "create_task",
      {
        title: "Revisar SQL (v2)",
        priority: "p2",
        energy: "alta",
        area_path: "estudos",
        due_on: "2026-12-30",
        idempotency_key: "live-update-seed",
      },
    );
    expect(created.payload).toMatchObject({ ok: true });
    const taskId = created.payload.taskId;

    const dry = await callTool<{
      ok: boolean;
      dryRun: boolean;
      title: string;
      dueOn: string | null;
      changed: string[];
    }>(handler, writeToken, "update_task", {
      task_id: taskId,
      title: "Revisar SQL (v3)",
      due_on: "2026-12-31",
      dry_run: true,
      idempotency_key: "live-update-dry",
    });
    expect(dry.payload).toMatchObject({
      ok: true,
      dryRun: true,
      title: "Revisar SQL (v3)",
      dueOn: "2026-12-31",
    });
    const untouched = await ctx.admin
      .from("tasks")
      .select("title, due_on")
      .eq("id", taskId)
      .single();
    expect(untouched.data).toMatchObject({
      title: "Revisar SQL (v2)",
      due_on: "2026-12-30",
    });

    const updated = await callTool<{
      ok: boolean;
      replayed: boolean;
      title: string;
      dueOn: string | null;
      energy: string;
      notes: string | null;
      areaId: string | null;
    }>(handler, writeToken, "update_task", {
      task_id: taskId,
      title: "Revisar SQL (v3)",
      note: "Com plano de execução",
      due_on: "2026-12-31",
      energy: "baixa",
      area_path: "estudos",
      idempotency_key: "live-update-1",
    });
    expect(updated.payload).toMatchObject({
      ok: true,
      replayed: false,
      title: "Revisar SQL (v3)",
      dueOn: "2026-12-31",
      energy: "baixa",
      notes: "Com plano de execução",
      areaId: ctx.areaId,
    });

    const row = await ctx.admin
      .from("tasks")
      .select("title, notes, due_on, energy, area_id")
      .eq("id", taskId)
      .single();
    expect(row.data).toMatchObject({
      title: "Revisar SQL (v3)",
      notes: "Com plano de execução",
      due_on: "2026-12-31",
      energy: "baixa",
      area_id: ctx.areaId,
    });

    const retry = await callTool<{ ok: boolean; replayed: boolean }>(
      handler,
      writeToken,
      "update_task",
      {
        task_id: taskId,
        title: "Revisar SQL (v3)",
        note: "Com plano de execução",
        due_on: "2026-12-31",
        energy: "baixa",
        area_path: "estudos",
        idempotency_key: "live-update-1",
      },
    );
    expect(retry.payload).toMatchObject({ ok: true, replayed: true });

    const cleared = await callTool<{
      ok: boolean;
      dueOn: string | null;
      notes: string | null;
    }>(handler, writeToken, "update_task", {
      task_id: taskId,
      due_on: null,
      note: null,
      idempotency_key: "live-update-clear",
    });
    expect(cleared.payload).toMatchObject({ ok: true, dueOn: null, notes: null });
    const clearedRow = await ctx.admin
      .from("tasks")
      .select("due_on, notes")
      .eq("id", taskId)
      .single();
    expect(clearedRow.data).toMatchObject({ due_on: null, notes: null });
  }, 30_000);

  it("postpone_task re-dates the task, bumps postponed_count and awards no XP", async () => {
    const created = await callTool<{ ok: boolean; taskId: string }>(
      handler,
      writeToken,
      "create_task",
      {
        title: "Adiar relatório",
        priority: "p3",
        due_on: "2026-12-31",
        idempotency_key: "live-postpone-seed",
      },
    );
    expect(created.payload).toMatchObject({ ok: true });
    const taskId = created.payload.taskId;

    const postponed = await callTool<{
      ok: boolean;
      replayed: boolean;
      status: string;
      previousStatus: string;
      postponedCount: number;
      dueOn: string | null;
      previousDueOn: string | null;
    }>(handler, writeToken, "postpone_task", {
      task_id: taskId,
      due_on: "2027-01-05",
      idempotency_key: "live-postpone-1",
    });
    expect(postponed.payload).toMatchObject({
      ok: true,
      replayed: false,
      status: "adiada",
      previousStatus: "foco",
      postponedCount: 1,
      dueOn: "2027-01-05",
      previousDueOn: "2026-12-31",
    });

    const row = await ctx.admin
      .from("tasks")
      .select("status, postponed_count, due_on, completed_at")
      .eq("id", taskId)
      .single();
    expect(row.data).toMatchObject({
      status: "adiada",
      postponed_count: 1,
      due_on: "2027-01-05",
      completed_at: null,
    });

    const retry = await callTool<{
      ok: boolean;
      replayed: boolean;
      postponedCount: number;
    }>(handler, writeToken, "postpone_task", {
      task_id: taskId,
      due_on: "2027-01-05",
      idempotency_key: "live-postpone-1",
    });
    expect(retry.payload).toMatchObject({ ok: true, replayed: true, postponedCount: 1 });

    const afterRow = await ctx.admin
      .from("tasks")
      .select("postponed_count")
      .eq("id", taskId)
      .single();
    expect(afterRow.data).toMatchObject({ postponed_count: 1 });
    const xp = await ctx.admin
      .from("xp_events")
      .select("id")
      .eq("owner_id", ctx.ownerId)
      .eq("ref_id", taskId);
    expect(xp.data ?? []).toHaveLength(0);
  }, 30_000);
});
