import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSupabaseRepos } from "@/lib/adapters/supabase";
import type { RepoClient } from "@/lib/adapters/supabase/errors";
import { createDeterministicProvider } from "@/lib/ai/deterministic";
import { addDays } from "@/lib/domain/kernel";
import { createMcpHandler, type McpHttpHandler } from "@/lib/mcp/server";
import { issueMcpToken } from "@/lib/mcp/tokens";
import { createMcpReadTools, MCP_READ_TOOL_NAMES } from "@/lib/mcp/tools";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

/**
 * Live read tools (TASK-8.1) against `plataforma` (`milife` schema).
 *
 * Seeds the golden demo fixture for owner A (25 completed tasks in the window
 * with 105 postponements, 16/19 weekly commitments, 9 ideas, 4 habits with 3
 * logs today, one draft review) plus owner B rows that must never leak. Calls
 * the real MCP handler with a read token and compares with domain numbers.
 * Focus minutes come from `insights_snapshots.metrics.focus` (there is no
 * focus table in the schema), seeded like the demo dataset.
 *
 * Skips when Supabase env is absent (fresh clone without .env.local).
 */
const hasEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
);

const SECRET = "integration-mcp-read-secret";
const NOW = new Date("2026-12-20T15:00:00.000Z");
const TODAY = "2026-12-20";
const WEEK_START = "2026-12-14";

const PRIORITIES = ["p1", "p2", "p3"] as const;
const OPEN_STATUSES = ["adiada", "foco", "pendente"] as const;
const POSTPONEMENTS = [12, 12, 12, 12, 12, 12, 12, 11, 10];
const IDEA_STATUSES = [
  "promoted",
  "tasked",
  "incubating",
  "incubating",
  "incubating",
  "incubating",
  "incubating",
  "incubating",
  "incubating",
] as const;

function atNoonSp(calendarDate: string): string {
  return new Date(`${calendarDate}T15:00:00.000Z`).toISOString();
}

async function setupOwner(admin: RepoClient, label: string) {
  const email = `mcp-read-${label}-${randomUUID()}@milife.test`;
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
    display_name: `MCP Read ${label}`,
    locale: "pt-BR",
    timezone: "America/Sao_Paulo",
  });
  if (profile.error) {
    throw new Error(`seed profile failed: ${profile.error.message}`);
  }
  return ownerId;
}

async function seedOwnerA(admin: RepoClient, ownerId: string) {
  const areaSpecs = [
    { slug: "carreira", count: 13 },
    { slug: "financas", count: 4 },
    { slug: "estudos", count: 3 },
    { slug: "saude", count: 2 },
    { slug: "relacoes", count: 2 },
    { slug: "casa", count: 1 },
  ] as const;
  const insertedAreas = await admin
    .from("areas")
    .insert(
      areaSpecs.map((spec, index) => ({
        owner_id: ownerId,
        slug: spec.slug,
        name_pt: `Área ${spec.slug}`,
        name_en: `Area ${spec.slug}`,
        intention_pt: `Intenção ${spec.slug}`,
        intention_en: `Intention ${spec.slug}`,
        pulse: "estavel",
        sort: index + 1,
      })),
    )
    .select("id, slug");
  if (insertedAreas.error) {
    throw new Error(`seed areas failed: ${insertedAreas.error.message}`);
  }
  const areaBySlug = new Map(
    (insertedAreas.data as { id: string; slug: string }[]).map((row) => [
      row.slug,
      row.id,
    ]),
  );
  const areaIds = areaSpecs.flatMap((spec) =>
    Array.from({ length: spec.count }, () => areaBySlug.get(spec.slug) ?? ""),
  );
  const carreira = areaBySlug.get("carreira") ?? "";

  const taskRows: Record<string, unknown>[] = [];
  for (let index = 0; index < 16; index += 1) {
    const day = addDays(WEEK_START, index % 7);
    taskRows.push({
      owner_id: ownerId,
      title: `Delivered ${index + 1}`,
      area_id: areaIds[index],
      energy: "media",
      status: "concluida",
      priority: PRIORITIES[index % PRIORITIES.length],
      postponed_count: 0,
      completed_at: atNoonSp(day),
    });
  }
  for (let index = 0; index < 9; index += 1) {
    taskRows.push({
      owner_id: ownerId,
      title: `Old ${index + 1}`,
      area_id: areaIds[16 + index],
      energy: "media",
      status: "concluida",
      priority: null,
      postponed_count: POSTPONEMENTS[index] ?? 0,
      completed_at: atNoonSp(addDays(WEEK_START, -14 + index)),
    });
  }
  for (let index = 0; index < 3; index += 1) {
    taskRows.push({
      owner_id: ownerId,
      title: `Open P${index + 1}`,
      area_id: null,
      energy: "alta",
      status: OPEN_STATUSES[index],
      priority: PRIORITIES[index],
      due_on: addDays(WEEK_START, 4 + index),
      postponed_count: index,
      completed_at: null,
    });
  }
  const tasks = await admin.from("tasks").insert(taskRows);
  if (tasks.error) {
    throw new Error(`seed tasks failed: ${tasks.error.message}`);
  }

  const ideas = await admin.from("ideas").insert(
    IDEA_STATUSES.map((status, index) => ({
      owner_id: ownerId,
      title: `Idea ${index + 1}`,
      body: "",
      area_id: carreira,
      kind: "produto",
      status,
    })),
  );
  if (ideas.error) {
    throw new Error(`seed ideas failed: ${ideas.error.message}`);
  }

  const insertedHabits = await admin
    .from("habits")
    .insert(
      [1, 2, 3, 4].map((index) => ({
        owner_id: ownerId,
        name: `Habit ${index}`,
        area_id: areaBySlug.get("saude") ?? null,
        cadence: "daily",
        target_per_week: 7,
        active: true,
        sort: index,
      })),
    )
    .select("id, sort")
    .order("sort", { ascending: true });
  if (insertedHabits.error) {
    throw new Error(`seed habits failed: ${insertedHabits.error.message}`);
  }
  const habitIds = (insertedHabits.data as { id: string }[]).map((row) => row.id);
  const logs = await admin.from("habit_logs").insert(
    habitIds.slice(0, 3).map((habitId) => ({
      owner_id: ownerId,
      habit_id: habitId,
      on_date: TODAY,
      done: true,
    })),
  );
  if (logs.error) {
    throw new Error(`seed habit logs failed: ${logs.error.message}`);
  }

  const review = await admin.from("reviews").insert({
    owner_id: ownerId,
    week_start: WEEK_START,
    advances: ["Finalizei o relatório"],
    blockers: "Sem foco à tarde",
    drops: "",
    next_week: "",
    ai_audit: null,
    status: "draft",
  });
  if (review.error) {
    throw new Error(`seed review failed: ${review.error.message}`);
  }

  const snapshot = await admin.from("insights_snapshots").insert({
    owner_id: ownerId,
    computed_on: TODAY,
    window_days: 30,
    metrics: { focus: { minutes: 860, hours: 14, minutesPart: 20 } },
  });
  if (snapshot.error) {
    throw new Error(`seed insights snapshot failed: ${snapshot.error.message}`);
  }
}

async function seedForeignOwner(admin: RepoClient, ownerId: string) {
  const area = await admin
    .from("areas")
    .insert({
      owner_id: ownerId,
      slug: "carreira",
      name_pt: "Área estrangeira",
      name_en: "Foreign area",
      pulse: "estavel",
      sort: 1,
    })
    .select("id")
    .single<{ id: string }>();
  if (area.error || !area.data) {
    throw new Error(`seed foreign area failed: ${area.error?.message ?? "no row"}`);
  }
  const task = await admin.from("tasks").insert({
    owner_id: ownerId,
    title: "Foreign priority",
    area_id: area.data.id,
    energy: "alta",
    status: "foco",
    priority: "p1",
    due_on: TODAY,
    completed_at: null,
  });
  if (task.error) {
    throw new Error(`seed foreign task failed: ${task.error.message}`);
  }
  const idea = await admin.from("ideas").insert({
    owner_id: ownerId,
    title: "Foreign idea",
    body: "",
    area_id: area.data.id,
    kind: "produto",
    status: "promoted",
  });
  if (idea.error) {
    throw new Error(`seed foreign idea failed: ${idea.error.message}`);
  }
  const habit = await admin
    .from("habits")
    .insert({
      owner_id: ownerId,
      name: "Foreign habit",
      area_id: area.data.id,
      cadence: "daily",
      target_per_week: 7,
      active: true,
      sort: 1,
    })
    .select("id")
    .single<{ id: string }>();
  if (habit.error || !habit.data) {
    throw new Error(`seed foreign habit failed: ${habit.error?.message ?? "no row"}`);
  }
  const log = await admin.from("habit_logs").insert({
    owner_id: ownerId,
    habit_id: habit.data.id,
    on_date: TODAY,
    done: true,
  });
  if (log.error) {
    throw new Error(`seed foreign log failed: ${log.error.message}`);
  }
  const review = await admin.from("reviews").insert({
    owner_id: ownerId,
    week_start: WEEK_START,
    advances: ["Foreign advance"],
    blockers: "",
    drops: "",
    next_week: "",
    status: "draft",
  });
  if (review.error) {
    throw new Error(`seed foreign review failed: ${review.error.message}`);
  }
  const snapshot = await admin.from("insights_snapshots").insert({
    owner_id: ownerId,
    computed_on: TODAY,
    window_days: 30,
    metrics: { focus: { minutes: 999, hours: 16, minutesPart: 39 } },
  });
  if (snapshot.error) {
    throw new Error(`seed foreign snapshot failed: ${snapshot.error.message}`);
  }
}

async function cleanupOwner(admin: RepoClient, ownerId: string) {
  for (const table of [
    "audit_log",
    "mcp_tokens",
    "insights_snapshots",
    "habit_logs",
    "habits",
    "reviews",
    "ideas",
    "tasks",
    "areas",
  ]) {
    await admin.from(table).delete().eq("owner_id", ownerId);
  }
  await admin.from("profiles").delete().eq("id", ownerId);
  await admin.auth.admin.deleteUser(ownerId);
}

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
        id: 20,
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

describe.skipIf(!hasEnv)("mcp read tools live", () => {
  let admin: RepoClient;
  let repos: ReturnType<typeof createSupabaseRepos>;
  let ownerId: string;
  let foreignId: string;
  let token: string;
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
    ownerId = await setupOwner(admin, "a");
    foreignId = await setupOwner(admin, "b");
    await seedOwnerA(admin, ownerId);
    await seedForeignOwner(admin, foreignId);

    const issued = await issueMcpToken(repos.mcp, {
      ownerId,
      name: "integration-read-tools",
      scopes: ["read"],
      secret: SECRET,
    });
    token = issued.token;
    handler = createMcpHandler({
      repos: repos.mcp,
      tokenSecret: SECRET,
      now: () => NOW,
      tools: createMcpReadTools({
        repos,
        provider: createDeterministicProvider(),
        now: () => NOW,
      }),
    });
  }, 60_000);

  afterAll(async () => {
    if (admin && ownerId) {
      await cleanupOwner(admin, ownerId);
    }
    if (admin && foreignId) {
      await cleanupOwner(admin, foreignId);
    }
  }, 60_000);

  it("tools/list advertises the eight read tools", async () => {
    const response = await handler(
      mcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }, token),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as RpcResponse<{
      tools: { name: string; description: string; inputSchema: unknown }[];
    }>;
    const tools = body.result?.tools ?? [];
    expect(tools.map((tool) => tool.name)).toEqual([...MCP_READ_TOOL_NAMES]);
    expect(tools.every((tool) => tool.description.length > 40)).toBe(true);
    expect(tools.every((tool) => tool.inputSchema)).toBe(true);
  }, 30_000);

  it("today returns the owner's 3 priorities, 3/4 habits and deterministic alert", async () => {
    const today = await callTool<{
      date: string;
      weekStart: string;
      completedToday: number;
      priorities: { title: string; priority: string }[];
      habits: {
        done: number;
        total: number;
        percent: number;
        items: { name: string; doneToday: boolean }[];
      };
      alert: { provider: string; output: { headline: string } } | null;
    }>(handler, token, "today");

    expect(today.date).toBe(TODAY);
    expect(today.weekStart).toBe(WEEK_START);
    expect(today.completedToday).toBe(2);
    expect(today.priorities.map((task) => task.title)).toEqual([
      "Open P1",
      "Open P2",
      "Open P3",
    ]);
    expect(today.habits).toMatchObject({ done: 3, total: 4, percent: 75 });
    expect(today.habits.items).toHaveLength(4);
    expect(today.habits.items.map((habit) => habit.doneToday)).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(today.alert?.provider).toBe("deterministic");
    expect(today.alert?.output.headline.length).toBeGreaterThan(0);
  }, 30_000);

  it("list_tasks filters by area and status without leaking the other owner", async () => {
    const byArea = await callTool<{
      total: number;
      tasks: { title: string; areaSlug: string | null }[];
    }>(handler, token, "list_tasks", { area: "carreira" });
    expect(byArea.total).toBe(13);
    expect(byArea.tasks.every((task) => task.areaSlug === "carreira")).toBe(true);
    expect(byArea.tasks.some((task) => task.title === "Foreign priority")).toBe(false);

    const byStatus = await callTool<{
      total: number;
      tasks: { title: string; status: string }[];
    }>(handler, token, "list_tasks", { status: "foco" });
    expect(byStatus.total).toBe(1);
    expect(byStatus.tasks[0]).toMatchObject({ title: "Open P2", status: "foco" });
  }, 30_000);

  it("list_tasks filters by due_from/due_to and excludes undated or foreign tasks", async () => {
    const windowed = await callTool<{
      total: number;
      filters: { dueFrom: string | null; dueTo: string | null };
      tasks: { title: string; dueOn: string | null }[];
    }>(handler, token, "list_tasks", { due_from: "2026-12-19", due_to: "2026-12-20" });
    expect(windowed.filters.dueFrom).toBe("2026-12-19");
    expect(windowed.filters.dueTo).toBe("2026-12-20");
    expect(windowed.total).toBe(2);
    expect(windowed.tasks.map((task) => task.title).sort()).toEqual([
      "Open P2",
      "Open P3",
    ]);

    // A bound excludes the undated completed tasks and the other owner's task.
    const all = await callTool<{ total: number }>(handler, token, "list_tasks", {});
    expect(all.total).toBe(28);
    expect(windowed.total).toBeLessThan(all.total);
  }, 30_000);

  it("get_insights matches the golden seed numbers (4,2x · 14h20m · 22% · 68/32 · 84% · 3/4)", async () => {
    const insights = await callTool<{
      procrastination: { completed: number; postponements: number; ratio: number };
      focus: { minutes: number; hours: number; minutesPart: number };
      ideaConversion: { total: number; converted: number; rate: number };
      balance: { total: number; topPercent: number; restPercent: number };
      consistency: { commitments: number; delivered: number; percent: number };
      habits: { done: number; total: number; percent: number };
      labels: Record<string, string>;
      areas: unknown[];
    }>(handler, token, "get_insights");

    expect(insights.procrastination).toEqual({
      completed: 25,
      postponements: 105,
      ratio: 4.2,
    });
    expect(insights.focus).toMatchObject({ minutes: 860, hours: 14, minutesPart: 20 });
    expect(insights.ideaConversion).toMatchObject({ total: 9, converted: 2, rate: 22 });
    expect(insights.balance).toMatchObject({
      total: 25,
      topPercent: 68,
      restPercent: 32,
    });
    expect(insights.consistency).toEqual({ commitments: 19, delivered: 16, percent: 84 });
    expect(insights.habits).toMatchObject({ done: 3, total: 4, percent: 75 });
    expect(insights.labels).toEqual({
      procrastination: "4,2x",
      focus: "14h20m",
      ideaConversion: "22%",
      balance: "68/32",
      consistency: "84%",
      habits: "3/4",
    });
    expect(insights.areas).toHaveLength(6);
  }, 30_000);

  it("weekly_review reads the draft with evidence and reports a missing week without inventing", async () => {
    const current = await callTool<{
      status: string;
      review: { advances: string[]; aiAudit: string | null } | null;
      progress: { completed: number; percent: number };
      evidence: { count: number };
      prefillAdvances: string[];
    }>(handler, token, "weekly_review");

    expect(current.status).toBe("draft");
    expect(current.review?.advances).toEqual(["Finalizei o relatório"]);
    expect(current.review?.aiAudit).toBeNull();
    expect(current.progress).toMatchObject({ completed: 2, percent: 50 });
    expect(current.evidence.count).toBe(16);
    expect(current.prefillAdvances).toHaveLength(16);

    const missing = await callTool<{
      status: string;
      review: unknown;
      progress: { completed: number };
      evidence: { count: number };
    }>(handler, token, "weekly_review", { weekStart: "2026-11-09" });
    expect(missing.status).toBe("missing");
    expect(missing.review).toBeNull();
    expect(missing.progress.completed).toBe(0);
    expect(missing.evidence.count).toBe(0);
  }, 30_000);

  it("ask_assistant answers through the AI service with the user's question", async () => {
    const answer = await callTool<{
      question: string;
      answer: string;
      provider: string;
      locale: string;
      model: string | null;
    }>(handler, token, "ask_assistant", { question: "O que eu faço agora?" });

    expect(answer.question).toBe("O que eu faço agora?");
    expect(answer.answer.length).toBeGreaterThan(0);
    expect(answer.provider).toBe("deterministic");
    expect(answer.locale).toBe("pt-BR");
    expect(answer.model).not.toBeNull();
  }, 30_000);
});
