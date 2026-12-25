import { McpError } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";
import { createDeterministicProvider } from "@/lib/ai/deterministic";
import type { AiProvider, AiRequest, AiResult } from "@/lib/ai/provider";
import type { Area } from "@/lib/domain/areas";
import type { Habit } from "@/lib/domain/habits";
import type { Idea, IdeaStatus } from "@/lib/domain/ideas";
import type {
  AuditEntry,
  InboxItem,
  McpRepo,
  McpToken,
  NewAuditEntry,
  StoredHabitLog,
} from "@/lib/domain/ports";
import type { Review } from "@/lib/domain/reviews";
import type { Task } from "@/lib/domain/tasks";
import type { McpReadRepos } from "@/lib/mcp/owner-repos";
import { createMcpHandler, type McpHttpHandler } from "@/lib/mcp/server";
import { hashMcpToken } from "@/lib/mcp/token";
import { createMcpReadTools, MCP_READ_TOOL_NAMES } from "@/lib/mcp/tools";

const SECRET = "unit-secret";
const READ = "mlf_read_tools";
const OWNER = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const TODAY = "2026-12-20";
const NOW = new Date("2026-12-20T15:00:00.000Z");

const AREA_IDS = {
  carreira: "00000000-0000-4000-8000-000000000101",
  financas: "00000000-0000-4000-8000-000000000102",
  estudos: "00000000-0000-4000-8000-000000000103",
  saude: "00000000-0000-4000-8000-000000000104",
  relacoes: "00000000-0000-4000-8000-000000000105",
  casa: "00000000-0000-4000-8000-000000000106",
} as const;

function area(key: keyof typeof AREA_IDS, sort: number, ownerId: string = OWNER): Area {
  return {
    id: AREA_IDS[key],
    ownerId,
    parentId: null,
    slug: key,
    namePt: `Área ${key}`,
    nameEn: `Area ${key}`,
    intentionPt: `Intenção ${key}`,
    intentionEn: `Intention ${key}`,
    pulse: "estavel",
    sort,
  };
}

const AREAS: Area[] = [
  area("carreira", 1),
  area("financas", 2),
  area("estudos", 3),
  area("saude", 4),
  area("relacoes", 5),
  area("casa", 6),
];

let taskSeq = 0;
function makeTask(overrides: Partial<Task> = {}): Task {
  taskSeq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(1000 + taskSeq).padStart(12, "0")}`,
    ownerId: OWNER,
    title: `Task ${taskSeq}`,
    notes: null,
    areaId: AREA_IDS.carreira,
    energy: "media",
    status: "concluida",
    priority: "p2",
    dueOn: null,
    postponedCount: 0,
    completedAt: new Date("2026-12-16T12:00:00.000Z"),
    createdAt: new Date("2026-12-01T12:00:00.000Z"),
    updatedAt: new Date("2026-12-16T12:00:00.000Z"),
    ...overrides,
  };
}

/**
 * Golden fixture mirroring the Stitch demo numbers through domain rules:
 * 25 completed tasks in the 30-day window with 105 postponements (4,2x);
 * area weights 13/4/3/2/2/1 -> 68/32; 16/19 critical commitments (84%);
 * 9 ideas with 2 converted (22%); 3/4 habits; focus 860 min (14h20m) in the week.
 * Also includes a second owner's rows that must never leak into the tools.
 */
function buildFixture() {
  taskSeq = 0;
  const areaIds: string[] = [
    ...Array.from({ length: 13 }, () => AREA_IDS.carreira),
    ...Array.from({ length: 4 }, () => AREA_IDS.financas),
    ...Array.from({ length: 3 }, () => AREA_IDS.estudos),
    ...Array.from({ length: 2 }, () => AREA_IDS.saude),
    ...Array.from({ length: 2 }, () => AREA_IDS.relacoes),
    AREA_IDS.casa,
  ];
  const priorities = ["p1", "p2", "p3"] as const;
  const statuses = ["adiada", "foco", "pendente"] as const;

  const delivered = Array.from({ length: 16 }, (_, index) => {
    const day = 14 + (index % 7);
    const completedAt = new Date(Date.UTC(2026, 11, day, 12));
    return makeTask({
      title: `Delivered ${index + 1}`,
      areaId: areaIds[index] ?? AREA_IDS.carreira,
      priority: priorities[index % priorities.length] ?? "p2",
      status: "concluida",
      postponedCount: 0,
      completedAt,
    });
  });

  const postponements = [12, 12, 12, 12, 12, 12, 12, 11, 10];
  const older = Array.from({ length: 9 }, (_, index) =>
    makeTask({
      title: `Old ${index + 1}`,
      areaId: areaIds[16 + index] ?? AREA_IDS.casa,
      priority: null,
      status: "concluida",
      postponedCount: postponements[index] ?? 0,
      completedAt: new Date(Date.UTC(2026, 11, 1 + index, 12)),
    }),
  );

  const open = Array.from({ length: 3 }, (_, index) =>
    makeTask({
      title: `Open P${index + 1}`,
      areaId: null,
      status: statuses[index] ?? "foco",
      priority: priorities[index] ?? "p1",
      dueOn: `2026-12-${String(18 + index).padStart(2, "0")}`,
      postponedCount: index,
      completedAt: null,
    }),
  );

  const foreignTask = makeTask({
    title: "Foreign priority",
    ownerId: OTHER,
    areaId: null,
    status: "foco",
    priority: "p1",
    dueOn: TODAY,
    completedAt: null,
  });

  const habits: Habit[] = Array.from({ length: 4 }, (_, index) => ({
    id: `habit-${index + 1}`,
    ownerId: OWNER,
    name: `Habit ${index + 1}`,
    areaId: AREA_IDS.saude,
    cadence: "daily",
    targetPerWeek: 7,
    active: true,
    sort: index + 1,
  }));
  const foreignHabit: Habit = {
    id: "habit-foreign",
    ownerId: OTHER,
    name: "Foreign habit",
    areaId: AREA_IDS.saude,
    cadence: "daily",
    targetPerWeek: 7,
    active: true,
    sort: 99,
  };
  const habitLogs: StoredHabitLog[] = [1, 2, 3].map((index) => ({
    ownerId: OWNER,
    habitId: `habit-${index}`,
    onDate: TODAY,
    done: true,
  }));
  const foreignLog: StoredHabitLog = {
    ownerId: OTHER,
    habitId: "habit-foreign",
    onDate: TODAY,
    done: true,
  };

  const ideaStatuses: IdeaStatus[] = [
    "promoted",
    "tasked",
    "incubating",
    "incubating",
    "incubating",
    "incubating",
    "incubating",
    "incubating",
    "incubating",
  ];
  const ideas: Idea[] = ideaStatuses.map((status, index) => ({
    id: `idea-${index + 1}`,
    ownerId: OWNER,
    title: `Idea ${index + 1}`,
    body: "",
    areaId: AREA_IDS.carreira,
    kind: "produto",
    status,
    createdAt: new Date("2026-12-01T12:00:00.000Z"),
  }));
  const foreignIdea: Idea = {
    id: "idea-foreign",
    ownerId: OTHER,
    title: "Foreign idea",
    body: "",
    areaId: AREA_IDS.carreira,
    kind: "produto",
    status: "promoted",
    createdAt: new Date("2026-12-01T12:00:00.000Z"),
  };

  const review: Review = {
    id: "review-1",
    ownerId: OWNER,
    weekStart: "2026-12-14",
    advances: ["Finalizei o relatório"],
    blockers: "Sem foco à tarde",
    drops: "",
    nextWeek: "",
    aiAudit: null,
    status: "draft",
    completedAt: null,
  };
  const foreignReview: Review = {
    ...review,
    id: "review-foreign",
    ownerId: OTHER,
    advances: ["Foreign advance"],
  };

  const inboxItems: InboxItem[] = [
    {
      id: "inbox-pending-1",
      ownerId: OWNER,
      rawText: "Comprar café #carreira",
      areaId: AREA_IDS.carreira,
      status: "pending",
      triagedKind: null,
      triagedId: null,
      createdAt: new Date("2026-12-19T10:00:00.000Z"),
      triagedAt: null,
    },
    {
      id: "inbox-pending-2",
      ownerId: OWNER,
      rawText: "Ligar para o contador",
      areaId: null,
      status: "pending",
      triagedKind: null,
      triagedId: null,
      createdAt: new Date("2026-12-20T09:00:00.000Z"),
      triagedAt: null,
    },
    {
      id: "inbox-triaged-1",
      ownerId: OWNER,
      rawText: "Enviar relatório",
      areaId: AREA_IDS.carreira,
      status: "triaged",
      triagedKind: "task",
      triagedId: "00000000-0000-4000-8000-000000009999",
      createdAt: new Date("2026-12-18T08:00:00.000Z"),
      triagedAt: new Date("2026-12-18T12:00:00.000Z"),
    },
    {
      id: "inbox-archived-1",
      ownerId: OWNER,
      rawText: "Ideia antiga",
      areaId: null,
      status: "archived",
      triagedKind: null,
      triagedId: null,
      createdAt: new Date("2026-12-17T08:00:00.000Z"),
      triagedAt: new Date("2026-12-17T09:00:00.000Z"),
    },
    {
      id: "inbox-foreign-1",
      ownerId: OTHER,
      rawText: "Foreign inbox item",
      areaId: null,
      status: "pending",
      triagedKind: null,
      triagedId: null,
      createdAt: new Date("2026-12-20T11:00:00.000Z"),
      triagedAt: null,
    },
  ];

  return {
    tasks: [...delivered, ...older, ...open, foreignTask],
    areas: [...AREAS, area("carreira", 9, OTHER)],
    ideas: [...ideas, foreignIdea],
    habits: [...habits, foreignHabit],
    habitLogs: [...habitLogs, foreignLog],
    reviews: [review, foreignReview],
    inbox: inboxItems,
  };
}

const FOCUS_ENTRIES = [
  { onDate: "2026-12-14", minutes: 180 },
  { onDate: "2026-12-15", minutes: 150 },
  { onDate: "2026-12-16", minutes: 140 },
  { onDate: "2026-12-17", minutes: 120 },
  { onDate: "2026-12-18", minutes: 150 },
  { onDate: "2026-12-19", minutes: 60 },
  { onDate: "2026-12-20", minutes: 60 },
] as const;

function buildRepos(fixture: ReturnType<typeof buildFixture>): McpReadRepos {
  const nope = async (..._args: unknown[]): Promise<never> => {
    throw new Error("not used in read tools");
  };
  return {
    tasks: {
      async list(filter = {}) {
        return fixture.tasks.filter(
          (task) =>
            (filter.status === undefined || task.status === filter.status) &&
            (filter.areaId === undefined || task.areaId === filter.areaId) &&
            (filter.energy === undefined || task.energy === filter.energy) &&
            (filter.priority === undefined || task.priority === filter.priority) &&
            (filter.dueFrom === undefined ||
              (task.dueOn !== null && task.dueOn >= filter.dueFrom)) &&
            (filter.dueTo === undefined ||
              (task.dueOn !== null && task.dueOn <= filter.dueTo)),
        );
      },
      async findById(id) {
        return fixture.tasks.find((task) => task.id === id) ?? null;
      },
      create: nope,
      save: nope,
    },
    areas: {
      async list() {
        return fixture.areas;
      },
      async findById(id) {
        return fixture.areas.find((entry) => entry.id === id) ?? null;
      },
      async findBySlug(slug) {
        return fixture.areas.find((entry) => entry.slug === slug) ?? null;
      },
      create: nope,
      save: nope,
    },
    ideas: {
      async list(filter = {}) {
        return fixture.ideas.filter(
          (idea) =>
            (filter.status === undefined || idea.status === filter.status) &&
            (filter.areaId === undefined || idea.areaId === filter.areaId),
        );
      },
      async findById(id) {
        return fixture.ideas.find((idea) => idea.id === id) ?? null;
      },
      create: nope,
      save: nope,
    },
    inbox: {
      async list(filter = {}) {
        return fixture.inbox.filter(
          (item) => filter.status === undefined || item.status === filter.status,
        );
      },
      async findById(id) {
        return fixture.inbox.find((item) => item.id === id) ?? null;
      },
      create: nope,
      save: nope,
    },
    content: {
      async listSkills() {
        return [];
      },
      async findSkill() {
        return null;
      },
      createSkill: nope,
      saveSkill: nope,
      async listExperiences() {
        return [];
      },
      createExperience: nope,
      saveExperience: nope,
      async listHabits(filter = {}) {
        return fixture.habits.filter(
          (habit) => filter.active === undefined || habit.active === filter.active,
        );
      },
      async findHabit(id) {
        return fixture.habits.find((habit) => habit.id === id) ?? null;
      },
      createHabit: nope,
      saveHabit: nope,
      async listHabitLogs(filter = {}) {
        return fixture.habitLogs.filter(
          (log) =>
            (filter.habitId === undefined || log.habitId === filter.habitId) &&
            (filter.from === undefined || log.onDate >= filter.from) &&
            (filter.to === undefined || log.onDate <= filter.to),
        );
      },
      saveHabitLog: nope,
    },
    reviews: {
      async list() {
        return fixture.reviews;
      },
      async findById(id) {
        return fixture.reviews.find((review) => review.id === id) ?? null;
      },
      async findByWeek(weekStart) {
        return fixture.reviews.find((review) => review.weekStart === weekStart) ?? null;
      },
      create: nope,
      save: nope,
    },
    gamification: {
      record: nope,
      async listXpEvents() {
        return [];
      },
      async listAchievements() {
        return [];
      },
      unlockAchievement: nope,
      async findDailyMission() {
        return null;
      },
      saveDailyMission: nope,
      markDailyMissionDone: nope,
      async getStreak(ownerId) {
        return ownerId === OWNER
          ? { current: 5, longest: 9, lastActiveOn: TODAY }
          : { current: 0, longest: 0, lastActiveOn: null };
      },
      saveStreak: nope,
    },
    insights: {
      async findSnapshot(owner, computedOn, windowDays) {
        if (owner !== OWNER || computedOn !== TODAY || windowDays !== 30) {
          return null;
        }
        return {
          ownerId: OWNER,
          computedOn: TODAY,
          windowDays: 30,
          metrics: { focus: { minutes: 555, hours: 9, minutesPart: 15 } },
        };
      },
      saveSnapshot: nope,
    },
  };
}

class RecordingProvider implements AiProvider {
  readonly name = "recording";
  readonly requests: AiRequest[] = [];
  private readonly inner = createDeterministicProvider();

  async complete(request: AiRequest): Promise<AiResult> {
    this.requests.push(request);
    return this.inner.complete(request);
  }

  async *stream(request: AiRequest): AsyncIterable<string> {
    this.requests.push(request);
    const result = await this.inner.complete(request);
    yield result.text;
  }
}

function makeToken(): McpToken {
  return {
    id: "tok-1",
    ownerId: OWNER,
    name: "unit-read",
    tokenHash: hashMcpToken(READ, SECRET),
    scopes: ["read"],
    revokedAt: null,
    lastUsedAt: null,
    createdAt: NOW,
  };
}

function memoryMcpRepo(tokens: McpToken[]): McpRepo {
  const audits: NewAuditEntry[] = [];
  return {
    async findTokenByHash(tokenHash) {
      return (
        tokens.find(
          (token) => token.tokenHash === tokenHash && token.revokedAt === null,
        ) ?? null
      );
    },
    async findTokenById(id) {
      return tokens.find((token) => token.id === id) ?? null;
    },
    async listTokens(ownerId) {
      return tokens.filter((token) => token.ownerId === ownerId);
    },
    async createToken(token) {
      const created: McpToken = {
        ...token,
        id: token.id ?? "created",
        revokedAt: null,
        lastUsedAt: null,
        createdAt: NOW,
      };
      tokens.push(created);
      return created;
    },
    async revokeToken() {},
    async touchToken() {},
    async recordAudit(entry) {
      audits.push(entry);
      const recorded: AuditEntry = {
        ...entry,
        id: `audit-${audits.length}`,
        params: entry.params ?? {},
        result: entry.result ?? {},
        resultSummary: entry.resultSummary ?? {},
        tokenId: entry.tokenId ?? null,
        idempotencyKey: entry.idempotencyKey ?? null,
        requestHash: entry.requestHash ?? null,
        dryRun: entry.dryRun === true,
        createdAt: NOW,
      };
      return recorded;
    },
    async listRecentAudit() {
      return [];
    },
    async findAuditByIdempotencyKey() {
      return null;
    },
  };
}

function mcpRequest(body: unknown): Request {
  return new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${READ}`,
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
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const response = await handler(
    mcpRequest({
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as RpcResponse<ToolCallResult>;
  if (body.error) {
    throw new Error(`JSON-RPC error ${body.error.code}: ${body.error.message}`);
  }
  const text = body.result?.content[0]?.text ?? "null";
  return JSON.parse(text) as T;
}

function setup(withFocusLoader = true) {
  const fixture = buildFixture();
  const repos = buildRepos(fixture);
  const provider = new RecordingProvider();
  const focusCalls: { ownerId: string; today: string; windowDays: number }[] = [];
  const tools = createMcpReadTools({
    repos,
    provider,
    now: () => NOW,
    ...(withFocusLoader
      ? {
          loadFocusEntries: async (context: {
            ownerId: string;
            today: string;
            windowDays: number;
          }) => {
            focusCalls.push(context);
            return FOCUS_ENTRIES;
          },
        }
      : {}),
  });
  const handler = createMcpHandler({
    repos: memoryMcpRepo([makeToken()]),
    tokenSecret: SECRET,
    now: () => NOW,
    tools,
  });
  return { handler, tools, provider, focusCalls };
}

describe("mcp read tools registry", () => {
  it("tools/list advertises exactly the eight read tools with clear schemas", async () => {
    const { handler, tools } = setup();
    expect(tools.map((tool) => tool.name)).toEqual([...MCP_READ_TOOL_NAMES]);
    expect(tools.every((tool) => tool.scope === "read")).toBe(true);

    const response = await handler(
      mcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as RpcResponse<{
      tools: {
        name: string;
        description: string;
        inputSchema: Record<string, unknown>;
      }[];
    }>;
    const listed = body.result?.tools ?? [];
    expect(listed.map((tool) => tool.name)).toEqual([...MCP_READ_TOOL_NAMES]);
    for (const tool of listed) {
      expect(tool.description.length).toBeGreaterThan(40);
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.inputSchema).not.toHaveProperty("$schema");
      expect(tool.inputSchema).toHaveProperty("properties");
    }
    const listTasks = listed.find((tool) => tool.name === "list_tasks");
    expect(listTasks?.inputSchema.properties).toMatchObject({
      status: { type: "string" },
      area: { type: "string" },
      due_from: { type: "string" },
      due_to: { type: "string" },
    });
  });
});

describe("mcp read tools — today", () => {
  it("returns 3 priorities, habits 3/4, streak and the assistant alert scoped to the owner", async () => {
    const { handler, provider } = setup();
    const today = await callTool<{
      date: string;
      weekStart: string;
      completedToday: number;
      streakDays: number;
      priorities: { title: string; priority: string; status: string }[];
      habits: {
        done: number;
        total: number;
        percent: number;
        allDone: boolean;
        items: { name: string; doneToday: boolean; dueToday: boolean }[];
      };
      alert: {
        provider: string;
        locale: string;
        model: string | null;
        output: { headline: string; action: string };
      } | null;
    }>(handler, "today");

    expect(today.date).toBe(TODAY);
    expect(today.weekStart).toBe("2026-12-14");
    expect(today.completedToday).toBe(2);
    expect(today.streakDays).toBe(5);
    expect(today.priorities.map((task) => task.title)).toEqual([
      "Open P1",
      "Open P2",
      "Open P3",
    ]);
    expect(today.priorities.map((task) => task.priority)).toEqual(["p1", "p2", "p3"]);
    expect(today.habits).toMatchObject({
      done: 3,
      total: 4,
      percent: 75,
      allDone: false,
    });
    expect(today.habits.items.map((habit) => habit.doneToday)).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(today.habits.items[3]?.dueToday).toBe(true);
    expect(today.alert).not.toBeNull();
    expect(today.alert?.provider).toBe("recording");
    expect(today.alert?.output.headline.length).toBeGreaterThan(0);
    expect(today.alert?.output.action.length).toBeGreaterThan(0);
    expect(provider.requests[0]?.task).toBe("diagnose_day");
    expect(provider.requests[0]?.locale).toBe("pt-BR");
  });
});

describe("mcp read tools — list_inbox", () => {
  it("lists the owner's inbox newest first, hides other owners and resolves area names", async () => {
    const { handler } = setup();
    const all = await callTool<{
      filters: { status: string | null };
      total: number;
      count: number;
      offset: number;
      items: {
        id: string;
        rawText: string;
        areaId: string | null;
        areaSlug: string | null;
        areaNamePt: string | null;
        status: string;
        triagedKind: string | null;
        triagedId: string | null;
        createdAt: string;
        triagedAt: string | null;
      }[];
    }>(handler, "list_inbox", {});

    expect(all.filters.status).toBeNull();
    expect(all.total).toBe(4);
    expect(all.count).toBe(4);
    expect(all.offset).toBe(0);
    expect(all.items.map((item) => item.id)).toEqual([
      "inbox-pending-2",
      "inbox-pending-1",
      "inbox-triaged-1",
      "inbox-archived-1",
    ]);
    expect(all.items.some((item) => item.id === "inbox-foreign-1")).toBe(false);
    const first = all.items[1];
    expect(first).toMatchObject({
      rawText: "Comprar café #carreira",
      areaId: AREA_IDS.carreira,
      areaSlug: "carreira",
      areaNamePt: "Área carreira",
      status: "pending",
    });
    expect(all.items[2]).toMatchObject({
      status: "triaged",
      triagedKind: "task",
      triagedId: "00000000-0000-4000-8000-000000009999",
      triagedAt: "2026-12-18T12:00:00.000Z",
    });
  });

  it("filters by status and paginates with limit and offset", async () => {
    const { handler } = setup();
    const pending = await callTool<{
      filters: { status: string | null };
      total: number;
      count: number;
      items: { id: string }[];
    }>(handler, "list_inbox", { status: "pending" });
    expect(pending.filters.status).toBe("pending");
    expect(pending.total).toBe(2);
    expect(pending.items.every((item) => item.id !== "inbox-foreign-1")).toBe(true);

    const page = await callTool<{
      total: number;
      count: number;
      offset: number;
      items: { id: string }[];
    }>(handler, "list_inbox", { limit: 1, offset: 1 });
    expect(page.total).toBe(4);
    expect(page.count).toBe(1);
    expect(page.offset).toBe(1);
    expect(page.items.map((item) => item.id)).toEqual(["inbox-pending-1"]);
  });

  it("rejects invalid status and out-of-range limit as invalid params", async () => {
    const { handler } = setup();
    const badStatus = await handler(
      mcpRequest({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "list_inbox", arguments: { status: "done" } },
      }),
    );
    const body = (await badStatus.json()) as { error?: { code: number } };
    expect(body.error?.code).toBe(-32602);

    const badLimit = await handler(
      mcpRequest({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "list_inbox", arguments: { limit: 0 } },
      }),
    );
    const limitBody = (await badLimit.json()) as { error?: { code: number } };
    expect(limitBody.error?.code).toBe(-32602);
  });
});

describe("mcp read tools — list_tasks", () => {
  it("filters by area slug and status and excludes another owner's task", async () => {
    const { handler } = setup();
    const byArea = await callTool<{
      filters: { area: { slug: string } | null };
      total: number;
      count: number;
      tasks: { title: string; areaSlug: string | null }[];
    }>(handler, "list_tasks", { area: "carreira" });
    expect(byArea.filters.area?.slug).toBe("carreira");
    expect(byArea.total).toBe(13);
    expect(byArea.count).toBe(13);
    expect(byArea.tasks.every((task) => task.areaSlug === "carreira")).toBe(true);
    expect(byArea.tasks.some((task) => task.title === "Foreign priority")).toBe(false);

    const limited = await callTool<{ total: number; count: number }>(
      handler,
      "list_tasks",
      { area: "carreira", limit: 5 },
    );
    expect(limited.total).toBe(13);
    expect(limited.count).toBe(5);

    const byStatus = await callTool<{
      total: number;
      filters: { status: string | null };
      tasks: { title: string; status: string; daysOverdue: number }[];
    }>(handler, "list_tasks", { status: "foco" });
    expect(byStatus.filters.status).toBe("foco");
    expect(byStatus.total).toBe(1);
    expect(byStatus.tasks[0]).toMatchObject({
      title: "Open P2",
      status: "foco",
      daysOverdue: 1,
    });
  });

  it("rejects an unknown area as invalid params", async () => {
    const { handler } = setup();
    const response = await handler(
      mcpRequest({
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: { name: "list_tasks", arguments: { area: "nao-existe" } },
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as RpcResponse<ToolCallResult>;
    const isRpcError = body.error !== undefined;
    const isToolError =
      body.result?.isError === true &&
      (body.result.content[0]?.text ?? "").includes("Unknown area");
    expect(isRpcError || isToolError).toBe(true);
  });

  it("filters by due_from/due_to (inclusive) and excludes undated tasks", async () => {
    const { handler } = setup();
    const windowed = await callTool<{
      filters: { dueFrom: string | null; dueTo: string | null };
      total: number;
      count: number;
      tasks: { title: string; dueOn: string | null }[];
    }>(handler, "list_tasks", { due_from: "2026-12-19", due_to: "2026-12-20" });

    expect(windowed.filters.dueFrom).toBe("2026-12-19");
    expect(windowed.filters.dueTo).toBe("2026-12-20");
    expect(windowed.total).toBe(2);
    expect(windowed.count).toBe(2);
    expect(windowed.tasks.map((task) => task.title).sort()).toEqual([
      "Open P2",
      "Open P3",
    ]);
    expect(windowed.tasks.every((task) => task.dueOn !== null)).toBe(true);
    // Another owner's task is due on 2026-12-20 and must never show up.
    expect(windowed.tasks.some((task) => task.title === "Foreign priority")).toBe(false);

    const fromOnly = await callTool<{ total: number; tasks: { title: string }[] }>(
      handler,
      "list_tasks",
      { due_from: "2026-12-20" },
    );
    expect(fromOnly.total).toBe(1);
    expect(fromOnly.tasks[0]?.title).toBe("Open P3");

    const toOnly = await callTool<{ total: number; tasks: { title: string }[] }>(
      handler,
      "list_tasks",
      { due_to: "2026-12-18" },
    );
    expect(toOnly.total).toBe(1);
    expect(toOnly.tasks[0]?.title).toBe("Open P1");

    // Without a date bound the undated (completed) tasks are still listed.
    const all = await callTool<{ total: number; filters: { dueFrom: string | null } }>(
      handler,
      "list_tasks",
      {},
    );
    expect(all.filters.dueFrom).toBeNull();
    expect(all.total).toBeGreaterThan(windowed.total);
  });

  it("rejects a reversed due window", async () => {
    const { handler } = setup();
    await expect(
      callTool(handler, "list_tasks", { due_from: "2026-12-20", due_to: "2026-12-18" }),
    ).rejects.toThrow(/due_from/);
  });
});

describe("mcp read tools — list_habits", () => {
  interface ListedHabit {
    id: string;
    name: string;
    slug: string;
    areaId: string | null;
    areaSlug: string | null;
    cadence: string;
    targetPerWeek: number;
    active: boolean;
    doneToday: boolean;
    weekCount: number;
    weekTargetMet: boolean;
    dueToday: boolean;
  }

  it("lists the owner's habits with this week's progress and leaves other owners out", async () => {
    const { handler } = setup();
    const listed = await callTool<{
      date: string;
      weekStart: string;
      weekEnd: string;
      summary: { done: number; total: number; percent: number; allDone: boolean };
      count: number;
      total: number;
      habits: ListedHabit[];
    }>(handler, "list_habits");

    expect(listed.date).toBe(TODAY);
    expect(listed.weekStart).toBe("2026-12-14");
    expect(listed.weekEnd).toBe("2026-12-20");
    expect(listed.total).toBe(4);
    expect(listed.count).toBe(4);
    expect(listed.summary).toEqual({ done: 3, total: 4, percent: 75, allDone: false });
    expect(listed.habits.map((habit) => habit.name)).toEqual([
      "Habit 1",
      "Habit 2",
      "Habit 3",
      "Habit 4",
    ]);
    expect(listed.habits.map((habit) => habit.slug)).toEqual([
      "habit-1",
      "habit-2",
      "habit-3",
      "habit-4",
    ]);
    expect(listed.habits.map((habit) => habit.id)).not.toContain("habit-foreign");
    expect(listed.habits[0]).toMatchObject({
      id: "habit-1",
      slug: "habit-1",
      areaId: AREA_IDS.saude,
      areaSlug: "saude",
      cadence: "daily",
      targetPerWeek: 7,
      active: true,
      doneToday: true,
      weekCount: 1,
      weekTargetMet: false,
      dueToday: false,
    });
    expect(listed.habits[3]).toMatchObject({
      id: "habit-4",
      doneToday: false,
      weekCount: 0,
      dueToday: true,
    });
  });

  it("filters by active flag", async () => {
    const { handler } = setup();
    const active = await callTool<{ total: number }>(handler, "list_habits", {
      active: true,
    });
    expect(active.total).toBe(4);

    const inactive = await callTool<{
      total: number;
      summary: { done: number; total: number; allDone: boolean };
      habits: ListedHabit[];
    }>(handler, "list_habits", { active: false });
    expect(inactive.total).toBe(0);
    expect(inactive.habits).toEqual([]);
    expect(inactive.summary).toEqual({ done: 0, total: 0, percent: 0, allDone: false });
  });
});

describe("mcp read tools — get_insights", () => {
  it("closes on the golden seed numbers 4,2x · 14h20m · 22% · 68/32 · 84% · 3/4", async () => {
    const { handler, focusCalls } = setup();
    const insights = await callTool<{
      today: string;
      windowDays: number;
      from: string;
      to: string;
      procrastination: { completed: number; postponements: number; ratio: number };
      focus: { minutes: number; hours: number; minutesPart: number };
      ideaConversion: { total: number; converted: number; rate: number };
      balance: { total: number; topPercent: number; restPercent: number };
      consistency: { commitments: number; delivered: number; percent: number };
      habits: { done: number; total: number; percent: number; allDone: boolean };
      labels: Record<string, string>;
      areas: { slug: string }[];
    }>(handler, "get_insights");

    expect(insights.today).toBe(TODAY);
    expect(insights.windowDays).toBe(30);
    expect(insights.from).toBe("2026-11-21");
    expect(insights.to).toBe(TODAY);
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
    expect(insights.habits).toEqual({ done: 3, total: 4, percent: 75, allDone: false });
    expect(insights.labels).toEqual({
      procrastination: "4,2x",
      focus: "14h20m",
      ideaConversion: "22%",
      balance: "68/32",
      consistency: "84%",
      habits: "3/4",
    });
    expect(insights.areas.map((entry) => entry.slug)).toEqual([
      "carreira",
      "financas",
      "estudos",
      "saude",
      "relacoes",
      "casa",
    ]);
    expect(focusCalls).toEqual([{ ownerId: OWNER, today: TODAY, windowDays: 30 }]);
  });

  it("falls back to insights_snapshots.metrics.focus when no focus loader is injected", async () => {
    const { handler } = setup(false);
    const insights = await callTool<{
      focus: { minutes: number; hours: number; minutesPart: number };
      labels: { focus: string };
    }>(handler, "get_insights");
    expect(insights.focus).toMatchObject({ minutes: 555, hours: 9, minutesPart: 15 });
    expect(insights.labels.focus).toBe("9h15m");

    const narrow = await callTool<{
      windowDays: number;
      focus: { minutes: number };
    }>(handler, "get_insights", { windowDays: 7 });
    expect(narrow.windowDays).toBe(7);
    expect(narrow.focus.minutes).toBe(555);
  });

  it("scopes the completed-task window when windowDays is supplied", async () => {
    const { handler } = setup();
    const insights = await callTool<{
      windowDays: number;
      from: string;
      procrastination: { completed: number; postponements: number; ratio: number };
      consistency: { commitments: number; percent: number };
    }>(handler, "get_insights", { windowDays: 7 });
    expect(insights.windowDays).toBe(7);
    expect(insights.from).toBe("2026-12-14");
    expect(insights.procrastination).toEqual({
      completed: 16,
      postponements: 0,
      ratio: 0,
    });
    expect(insights.consistency).toEqual({ commitments: 19, delivered: 16, percent: 84 });
  });
});

describe("mcp read tools — weekly_review", () => {
  it("returns the draft state, progress, evidence and prefill for the current week", async () => {
    const { handler } = setup();
    const review = await callTool<{
      weekStart: string;
      weekEnd: string;
      status: string;
      review: {
        advances: string[];
        blockers: string;
        aiAudit: string | null;
        status: string;
      } | null;
      progress: {
        step: string;
        completed: number;
        total: number;
        percent: number;
        completedSteps: string[];
        missingSteps: string[];
      };
      evidence: { count: number; items: { title: string; areaSlug: string | null }[] };
      prefillAdvances: string[];
    }>(handler, "weekly_review");

    expect(review.weekStart).toBe("2026-12-14");
    expect(review.weekEnd).toBe("2026-12-20");
    expect(review.status).toBe("draft");
    expect(review.review).toMatchObject({
      advances: ["Finalizei o relatório"],
      blockers: "Sem foco à tarde",
      aiAudit: null,
      status: "draft",
    });
    expect(review.progress).toMatchObject({
      step: "advances",
      completed: 2,
      total: 4,
      percent: 50,
    });
    expect(review.progress.completedSteps).toEqual(["advances", "blockers"]);
    expect(review.progress.missingSteps).toEqual(["drops", "nextWeek"]);
    expect(review.evidence.count).toBe(16);
    expect(review.prefillAdvances).toHaveLength(16);
    expect(review.evidence.items.some((item) => item.areaSlug === "carreira")).toBe(true);
    expect(review.review?.advances).not.toContain("Foreign advance");
  });

  it("returns missing status without inventing a draft for an empty week", async () => {
    const { handler } = setup();
    const review = await callTool<{
      status: string;
      review: unknown;
      progress: { completed: number; percent: number };
      evidence: { count: number };
      prefillAdvances: string[];
    }>(handler, "weekly_review", { weekStart: "2026-11-09" });
    expect(review.status).toBe("missing");
    expect(review.review).toBeNull();
    expect(review.progress).toMatchObject({ completed: 0, percent: 0 });
    expect(review.evidence.count).toBe(0);
    expect(review.prefillAdvances).toEqual([]);
  });

  it("rejects a weekStart that is not a Monday", async () => {
    const { tools } = setup();
    const weekly = tools.find((tool) => tool.name === "weekly_review");
    expect(weekly).toBeDefined();
    const token = makeToken();
    await expect(
      weekly?.handler({ weekStart: "2026-12-15" }, { token, ownerId: OWNER }),
    ).rejects.toBeInstanceOf(McpError);
  });
});

describe("mcp read tools — ask_assistant", () => {
  it("calls the injected AI provider with the question and day facts", async () => {
    const { handler, provider } = setup();
    const answer = await callTool<{
      question: string;
      answer: string;
      locale: string;
      provider: string;
      model: string | null;
    }>(handler, "ask_assistant", { question: "O que eu faço agora?", locale: "en-US" });

    expect(answer.question).toBe("O que eu faço agora?");
    expect(answer.answer.length).toBeGreaterThan(0);
    expect(answer.locale).toBe("en-US");
    expect(answer.provider).toBe("recording");
    expect(answer.model).not.toBeNull();
    const chatRequest = provider.requests.find(
      (request) => request.responseFormat === "text",
    );
    expect(chatRequest).toBeDefined();
    expect(chatRequest?.messages.at(-1)).toMatchObject({
      role: "user",
      content: "O que eu faço agora?",
    });
    expect(chatRequest).toHaveProperty("facts");
  });

  it("rejects an empty question", async () => {
    const { handler } = setup();
    const response = await handler(
      mcpRequest({
        jsonrpc: "2.0",
        id: 12,
        method: "tools/call",
        params: { name: "ask_assistant", arguments: { question: "   " } },
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as RpcResponse<ToolCallResult>;
    const isRpcError = body.error !== undefined;
    const isToolError = body.result?.isError === true;
    expect(isRpcError || isToolError).toBe(true);
  });
});
