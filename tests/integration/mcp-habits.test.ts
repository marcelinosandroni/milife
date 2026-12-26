import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSupabaseRepos } from "@/lib/adapters/supabase";
import type { RepoClient } from "@/lib/adapters/supabase/errors";
import { createDeterministicProvider } from "@/lib/ai/deterministic";
import { createArea } from "@/lib/domain/areas";
import { toCalendarDate } from "@/lib/domain/kernel";
import { createMcpHandler, type McpHttpHandler } from "@/lib/mcp/server";
import { issueMcpToken } from "@/lib/mcp/tokens";
import { createMcpReadTools } from "@/lib/mcp/tools";
import { createWriteTools } from "@/lib/mcp/write-tools";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

/**
 * Live MCP habits tools against the `plataforma` project (`milife` schema):
 * `list_habits` (read) and `log_habit` / `create_habit` (write), with a second
 * owner proving cross-tenant isolation, `dry_run` persistindo zero linhas and
 * idempotency replay keyed by `audit_log.idempotency_key`.
 *
 * Skips when Supabase env is absent (fresh clone without .env.local).
 */
const hasEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
);

const SECRET = "integration-mcp-habits-secret";
const NOW = new Date();
const TODAY = toCalendarDate(NOW);

const ALL_TOOLS = [
  "today",
  "list_tasks",
  "list_inbox",
  "list_areas",
  "list_habits",
  "get_insights",
  "weekly_review",
  "ask_assistant",
  "capture",
  "complete_task",
  "create_idea",
  "create_task",
  "update_task",
  "postpone_task",
  "triage_inbox",
  "log_habit",
  "create_habit",
];

function mcpRequest(body: unknown, token: string): Request {
  return new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
}

interface RpcResponse<T = unknown> {
  result?: T;
  error?: { code: number; message: string };
}

interface ToolCallResult {
  content: { type: string; text: string }[];
  isError?: boolean;
}

async function callTool<T>(
  handler: McpHttpHandler,
  token: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const response = await handler(
    mcpRequest(
      {
        jsonrpc: "2.0",
        id: 31,
        method: "tools/call",
        params: { name, arguments: args },
      },
      token,
    ),
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as RpcResponse<ToolCallResult>;
  if (body.error) {
    throw new Error(`JSON-RPC error ${body.error.code}: ${body.error.message}`);
  }
  return JSON.parse(body.result?.content[0]?.text ?? "null") as T;
}

async function setupOwner(
  admin: RepoClient,
  repos: ReturnType<typeof createSupabaseRepos>,
  label: string,
  areaId: string | null,
): Promise<{ ownerId: string; areaId: string | null }> {
  const created = await admin.auth.admin.createUser({
    email: `mcp-habits-${label}-${randomUUID()}@milife.test`,
    password: randomUUID(),
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    throw new Error(`createUser failed: ${created.error?.message ?? "no user"}`);
  }
  const ownerId = created.data.user.id;
  const profile = await admin.from("profiles").insert({
    id: ownerId,
    display_name: `MCP Habits ${label}`,
    locale: "pt-BR",
    timezone: "America/Sao_Paulo",
  });
  if (profile.error) {
    throw new Error(`seed profile failed: ${profile.error.message}`);
  }

  let seededAreaId: string | null = null;
  if (areaId === "seed") {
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
    seededAreaId = area.value.id;
  }
  return { ownerId, areaId: seededAreaId };
}

async function cleanupOwner(admin: RepoClient, ownerId: string) {
  const tables = [
    "audit_log",
    "habit_logs",
    "habits",
    "xp_events",
    "mcp_tokens",
    "areas",
  ];
  for (const table of tables) {
    await admin.from(table).delete().eq("owner_id", ownerId);
  }
  await admin.from("profiles").delete().eq("id", ownerId);
  await admin.auth.admin.deleteUser(ownerId);
}

describe.skipIf(!hasEnv)("mcp habits tools live", () => {
  let admin: RepoClient;
  let repos: ReturnType<typeof createSupabaseRepos>;
  let ownerId: string;
  let areaId: string | null;
  let foreignId: string;
  let token: string;
  let foreignToken: string;
  let handler: McpHttpHandler;

  beforeAll(async () => {
    const config = parseSupabaseEnv();
    admin = createClient(
      config.NEXT_PUBLIC_SUPABASE_URL,
      config.SUPABASE_SERVICE_ROLE_KEY ?? "",
      {
        db: { schema: config.SUPABASE_DB_SCHEMA },
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
    repos = createSupabaseRepos(admin);
    ({ ownerId, areaId } = await setupOwner(admin, repos, "a", "seed"));
    ({ ownerId: foreignId } = await setupOwner(admin, repos, "b", null));

    const issuedA = await issueMcpToken(repos.mcp, {
      ownerId,
      name: "integration-habits-a",
      scopes: ["read", "write"],
      secret: SECRET,
    });
    token = issuedA.token;
    const issuedB = await issueMcpToken(repos.mcp, {
      ownerId: foreignId,
      name: "integration-habits-b",
      scopes: ["read", "write"],
      secret: SECRET,
    });
    foreignToken = issuedB.token;

    handler = createMcpHandler({
      repos: repos.mcp,
      tokenSecret: SECRET,
      now: () => NOW,
      tools: [
        ...createMcpReadTools({
          repos,
          provider: createDeterministicProvider(),
          now: () => NOW,
        }),
        ...createWriteTools({ repos, now: () => NOW }),
      ],
    });
  }, 60_000);

  afterAll(async () => {
    if (admin && ownerId) await cleanupOwner(admin, ownerId);
    if (admin && foreignId) await cleanupOwner(admin, foreignId);
  }, 60_000);

  it("tools/list exposes the habits tools alongside the existing ones", async () => {
    const response = await handler(
      mcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }, token),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as RpcResponse<{
      tools: { name: string; description: string; inputSchema: unknown }[];
    }>;
    const tools = body.result?.tools ?? [];
    expect(tools.map((tool) => tool.name)).toEqual(ALL_TOOLS);
    expect(tools.every((tool) => tool.description.length > 40)).toBe(true);
    const logHabit = tools.find((tool) => tool.name === "log_habit");
    expect(logHabit?.inputSchema).toMatchObject({
      type: "object",
      required: ["idempotency_key"],
    });
  }, 30_000);

  it("create_habit honors dry_run, persists once, replays the key and shows up in list_habits and today", async () => {
    const dry = await callTool<{
      ok: boolean;
      dryRun: boolean;
      habitId: string | null;
      title: string;
      slug: string;
      areaId: string | null;
      cadence: string;
      targetPerWeek: number;
      active: boolean;
    }>(handler, token, "create_habit", {
      title: "Ler 30 min",
      area_slug: "estudos",
      cadence: "daily",
      idempotency_key: "live-habit-create-1",
      dry_run: true,
    });
    expect(dry).toMatchObject({
      ok: true,
      dryRun: true,
      habitId: null,
      title: "Ler 30 min",
      slug: "ler-30-min",
      areaId,
      cadence: "daily",
      targetPerWeek: 7,
      active: true,
    });
    const afterDry = await admin.from("habits").select("id").eq("owner_id", ownerId);
    expect(afterDry.data ?? []).toHaveLength(0);

    const real = await callTool<{
      ok: boolean;
      dryRun: boolean;
      replayed: boolean;
      habitId: string;
      title: string;
      slug: string;
      areaId: string | null;
      cadence: string;
      targetPerWeek: number;
      active: boolean;
    }>(handler, token, "create_habit", {
      title: "Ler 30 min",
      area_slug: "estudos",
      cadence: "daily",
      idempotency_key: "live-habit-create-1",
    });
    expect(real).toMatchObject({
      ok: true,
      dryRun: false,
      replayed: false,
      title: "Ler 30 min",
      slug: "ler-30-min",
      areaId,
      cadence: "daily",
      targetPerWeek: 7,
      active: true,
    });
    expect(real.habitId).toMatch(/^[0-9a-f-]{36}$/);

    const stored = await admin
      .from("habits")
      .select("id, owner_id, name, area_id, cadence, target_per_week, active")
      .eq("id", real.habitId)
      .single<{
        id: string;
        owner_id: string;
        name: string;
        area_id: string | null;
        cadence: string;
        target_per_week: number;
        active: boolean;
      }>();
    expect(stored.error).toBeNull();
    expect(stored.data).toMatchObject({
      owner_id: ownerId,
      name: "Ler 30 min",
      area_id: areaId,
      cadence: "daily",
      target_per_week: 7,
      active: true,
    });

    const replay = await callTool<{ ok: boolean; habitId: string; replayed: boolean }>(
      handler,
      token,
      "create_habit",
      {
        title: "Ler 30 min",
        area_slug: "estudos",
        cadence: "daily",
        idempotency_key: "live-habit-create-1",
      },
    );
    expect(replay).toMatchObject({
      ok: true,
      habitId: real.habitId,
      replayed: true,
    });
    const habits = await admin.from("habits").select("id").eq("owner_id", ownerId);
    expect(habits.data ?? []).toHaveLength(1);

    const listed = await callTool<{
      total: number;
      summary: { done: number; total: number; percent: number };
      habits: {
        id: string;
        name: string;
        slug: string;
        areaSlug: string | null;
        doneToday: boolean;
        weekCount: number;
        dueToday: boolean;
      }[];
    }>(handler, token, "list_habits", {});
    expect(listed.total).toBe(1);
    expect(listed.summary).toMatchObject({ done: 0, total: 1, percent: 0 });
    expect(listed.habits[0]).toMatchObject({
      id: real.habitId,
      name: "Ler 30 min",
      slug: "ler-30-min",
      areaSlug: "estudos",
      doneToday: false,
      weekCount: 0,
      dueToday: true,
    });

    const today = await callTool<{
      habits: {
        total: number;
        done: number;
        items: { id: string; name: string; doneToday: boolean }[];
      };
    }>(handler, token, "today", {});
    expect(today.habits.total).toBe(1);
    expect(today.habits.done).toBe(0);
    expect(today.habits.items[0]).toMatchObject({
      id: real.habitId,
      name: "Ler 30 min",
      doneToday: false,
    });

    const audit = await admin
      .from("audit_log")
      .select("tool, idempotency_key, dry_run")
      .eq("owner_id", ownerId)
      .eq("idempotency_key", "live-habit-create-1");
    expect(audit.data ?? []).toHaveLength(1);
    expect(audit.data?.[0]).toMatchObject({
      tool: "tools/call:create_habit",
      dry_run: false,
    });
  }, 60_000);

  it("log_habit persists one habit_log with XP, same-day repeat is a no-op and replay keeps one row", async () => {
    const created = await admin
      .from("habits")
      .select("id")
      .eq("owner_id", ownerId)
      .single<{ id: string }>();
    if (created.error || !created.data) throw new Error("habit missing");
    const habitId = created.data.id;

    const dry = await callTool<{
      ok: boolean;
      dryRun: boolean;
      habitId: string;
      onDate: string;
      created: boolean;
      xp: number;
      wouldAwardXp: number;
    }>(handler, token, "log_habit", {
      habit_id: habitId,
      on_date: TODAY,
      idempotency_key: "live-habit-log-1",
      dry_run: true,
    });
    expect(dry).toMatchObject({
      ok: true,
      dryRun: true,
      habitId,
      onDate: TODAY,
      created: true,
      xp: 0,
      wouldAwardXp: 5,
    });
    const afterDryLogs = await admin
      .from("habit_logs")
      .select("id")
      .eq("habit_id", habitId);
    expect(afterDryLogs.data ?? []).toHaveLength(0);
    const afterDryXp = await admin.from("xp_events").select("id").eq("owner_id", ownerId);
    expect(afterDryXp.data ?? []).toHaveLength(0);

    const real = await callTool<{
      ok: boolean;
      dryRun: boolean;
      replayed: boolean;
      habitId: string;
      onDate: string;
      created: boolean;
      alreadyDone: boolean;
      xp: number;
    }>(handler, token, "log_habit", {
      habit_id: habitId,
      on_date: TODAY,
      idempotency_key: "live-habit-log-1",
    });
    expect(real).toMatchObject({
      ok: true,
      dryRun: false,
      replayed: false,
      habitId,
      onDate: TODAY,
      created: true,
      alreadyDone: false,
      xp: 5,
    });

    const logs = await admin
      .from("habit_logs")
      .select("owner_id, habit_id, on_date, done")
      .eq("habit_id", habitId);
    expect(logs.data ?? []).toHaveLength(1);
    expect(logs.data?.[0]).toMatchObject({
      owner_id: ownerId,
      habit_id: habitId,
      on_date: TODAY,
      done: true,
    });

    const xp = await admin
      .from("xp_events")
      .select("kind, points, ref_id, on_date")
      .eq("owner_id", ownerId);
    expect(xp.data ?? []).toHaveLength(1);
    expect(xp.data?.[0]).toMatchObject({
      kind: "habit_done",
      points: 5,
      ref_id: habitId,
      on_date: TODAY,
    });

    // Same day, fresh key: 1×/day no-op — no second log, no extra XP.
    const sameDay = await callTool<{
      ok: boolean;
      created: boolean;
      alreadyDone: boolean;
      xp: number;
      replayed: boolean;
    }>(handler, token, "log_habit", {
      habit_id: habitId,
      on_date: TODAY,
      idempotency_key: "live-habit-log-2",
    });
    expect(sameDay).toMatchObject({
      ok: true,
      created: false,
      alreadyDone: true,
      xp: 0,
      replayed: false,
    });
    const logsAfterRepeat = await admin
      .from("habit_logs")
      .select("id")
      .eq("habit_id", habitId);
    expect(logsAfterRepeat.data ?? []).toHaveLength(1);
    const xpAfterRepeat = await admin
      .from("xp_events")
      .select("id")
      .eq("owner_id", ownerId);
    expect(xpAfterRepeat.data ?? []).toHaveLength(1);

    // Replay of the first key returns the stored response, still one row each.
    const replay = await callTool<{
      ok: boolean;
      replayed: boolean;
      created: boolean;
      xp: number;
    }>(handler, token, "log_habit", {
      habit_id: habitId,
      on_date: TODAY,
      idempotency_key: "live-habit-log-1",
    });
    expect(replay).toMatchObject({
      ok: true,
      replayed: true,
      created: true,
      xp: 5,
    });
    const logsAfterReplay = await admin
      .from("habit_logs")
      .select("id")
      .eq("habit_id", habitId);
    expect(logsAfterReplay.data ?? []).toHaveLength(1);

    // list_habits now shows the weekly progress.
    const listed = await callTool<{
      summary: { done: number; total: number; percent: number };
      habits: {
        id: string;
        doneToday: boolean;
        weekCount: number;
        weekTargetMet: boolean;
        dueToday: boolean;
      }[];
    }>(handler, token, "list_habits", {});
    expect(listed.summary).toMatchObject({ done: 1, total: 1, percent: 100 });
    expect(listed.habits[0]).toMatchObject({
      id: habitId,
      doneToday: true,
      weekCount: 1,
      weekTargetMet: false,
      dueToday: false,
    });

    const audit = await admin
      .from("audit_log")
      .select("tool, idempotency_key, request_hash, dry_run, result_summary")
      .eq("owner_id", ownerId)
      .eq("idempotency_key", "live-habit-log-1");
    expect(audit.data ?? []).toHaveLength(1);
    expect(audit.data?.[0]).toMatchObject({
      tool: "tools/call:log_habit",
      dry_run: false,
    });
    expect(audit.data?.[0]?.request_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(audit.data?.[0]?.result_summary).toMatchObject({
      ok: true,
      habitId,
      replayed: false,
    });
  }, 60_000);

  it("another owner's token neither sees the habit nor logs or links to it", async () => {
    const created = await admin
      .from("habits")
      .select("id")
      .eq("owner_id", ownerId)
      .single<{ id: string }>();
    if (created.error || !created.data) throw new Error("habit missing");
    const habitId = created.data.id;

    const listed = await callTool<{ total: number; habits: unknown[] }>(
      handler,
      foreignToken,
      "list_habits",
      {},
    );
    expect(listed.total).toBe(0);
    expect(listed.habits).toEqual([]);

    const logBySlug = await callTool<{ ok: boolean; error: { code: string } }>(
      handler,
      foreignToken,
      "log_habit",
      { habit_slug: "ler-30-min", idempotency_key: "foreign-log-slug" },
    );
    expect(logBySlug).toMatchObject({
      ok: false,
      error: { code: "not_found", message: "habit_not_found" },
    });

    const logByID = await callTool<{ ok: boolean; error: { code: string } }>(
      handler,
      foreignToken,
      "log_habit",
      {
        habit_id: habitId,
        on_date: TODAY,
        idempotency_key: "foreign-log-id",
      },
    );
    expect(logByID).toMatchObject({
      ok: false,
      error: { code: "not_found", message: "habit_not_found" },
    });

    const logs = await admin
      .from("habit_logs")
      .select("owner_id, habit_id")
      .eq("habit_id", habitId);
    expect(logs.data ?? []).toHaveLength(1);
    expect(logs.data?.[0]?.owner_id).toBe(ownerId);
    const foreignLogs = await admin
      .from("habit_logs")
      .select("id")
      .eq("owner_id", foreignId);
    expect(foreignLogs.data ?? []).toHaveLength(0);

    // A's area is invisible to B: create_habit refuses the slug.
    const createInForeignArea = await callTool<{
      ok: boolean;
      error: { code: string; message: string };
    }>(handler, foreignToken, "create_habit", {
      title: "Hábito intruso",
      area_slug: "estudos",
      idempotency_key: "foreign-create-1",
    });
    expect(createInForeignArea).toMatchObject({
      ok: false,
      error: { code: "not_found", message: "area_not_found" },
    });
    const foreignHabits = await admin
      .from("habits")
      .select("id")
      .eq("owner_id", foreignId);
    expect(foreignHabits.data ?? []).toHaveLength(0);

    const today = await callTool<{ habits: { total: number; items: unknown[] } }>(
      handler,
      foreignToken,
      "today",
      {},
    );
    expect(today.habits.total).toBe(0);
    expect(today.habits.items).toEqual([]);
  }, 60_000);
});
