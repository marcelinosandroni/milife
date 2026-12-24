import { describe, expect, it } from "vitest";
import type { Area } from "@/lib/domain/areas";
import type { Habit } from "@/lib/domain/habits";
import type {
  AuditEntry,
  McpRepo,
  McpToken,
  NewAuditEntry,
  Repositories,
} from "@/lib/domain/ports";
import type { Task } from "@/lib/domain/tasks";
import { createMcpHandler } from "@/lib/mcp/server";
import { hashMcpToken } from "@/lib/mcp/token";
import { createWriteTools, type WriteToolRepos } from "@/lib/mcp/write-tools";
import { createFakeRepos, createFakeState, type FakeState } from "./helpers/fake-repos";

const SECRET = "write-unit-secret";
const OWNER = "owner-1";
const NOW = new Date("2026-12-20T15:00:00.000Z");
const WRITE_TOKEN = "mlf_write";

interface McpMemory {
  repo: McpRepo;
  audits: AuditEntry[];
}

/** In-memory McpRepo with a real unique (token_id, idempotency_key) constraint. */
function createMcpMemory(tokens: McpToken[]): McpMemory {
  const audits: AuditEntry[] = [];
  let seq = 0;
  const repo: McpRepo = {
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
        id: token.id ?? `tok-${tokens.length + 1}`,
        revokedAt: null,
        lastUsedAt: null,
        createdAt: NOW,
      };
      tokens.push(created);
      return created;
    },
    async revokeToken(id, now) {
      const target = tokens.find((token) => token.id === id);
      if (target) target.revokedAt = now;
    },
    async touchToken() {},
    async recordAudit(entry: NewAuditEntry) {
      const duplicate = audits.some(
        (row) =>
          entry.idempotencyKey != null &&
          row.tokenId === (entry.tokenId ?? null) &&
          row.idempotencyKey === entry.idempotencyKey,
      );
      if (duplicate) {
        throw new Error("duplicate idempotency_key");
      }
      seq += 1;
      const stored: AuditEntry = {
        id: `audit-${seq}`,
        ownerId: entry.ownerId,
        tool: entry.tool,
        params: entry.params ?? {},
        result: entry.result ?? {},
        resultSummary: entry.resultSummary ?? {},
        tokenId: entry.tokenId ?? null,
        idempotencyKey: entry.idempotencyKey ?? null,
        requestHash: entry.requestHash ?? null,
        dryRun: entry.dryRun === true,
        createdAt: NOW,
      };
      audits.push(stored);
      return stored;
    },
    async listRecentAudit() {
      return [];
    },
    async findAuditByIdempotencyKey(tokenId, idempotencyKey) {
      return (
        audits.find(
          (row) => row.tokenId === tokenId && row.idempotencyKey === idempotencyKey,
        ) ?? null
      );
    },
  };
  return { repo, audits };
}

function makeToken(overrides: Partial<McpToken> = {}): McpToken {
  return {
    id: "tok-1",
    ownerId: OWNER,
    name: "unit-write",
    tokenHash: hashMcpToken(WRITE_TOKEN, SECRET),
    scopes: ["read", "write"],
    revokedAt: null,
    lastUsedAt: null,
    createdAt: NOW,
    ...overrides,
  };
}

const READ_TOKEN = "mlf_read";
const READ_ONLY = makeToken({
  id: "tok-read",
  name: "unit-read",
  tokenHash: hashMcpToken(READ_TOKEN, SECRET),
  scopes: ["read"],
});

function seedArea(state: FakeState, id = "area-1", slug = "estudos"): Area {
  const area: Area = {
    id,
    ownerId: OWNER,
    parentId: null,
    slug,
    namePt: "Estudos",
    nameEn: "Studies",
    intentionPt: "Aprender",
    intentionEn: "Learn",
    pulse: "estavel",
    sort: 0,
  };
  state.areas.push(area);
  return area;
}

const TASK_ID = "22222222-2222-4222-8222-222222222222";
const FOREIGN_TASK_ID = "33333333-3333-4333-8333-333333333333";

const HABIT_ID = "44444444-4444-4444-8444-444444444444";
const FOREIGN_HABIT_ID = "55555555-5555-4555-8555-555555555555";

function seedHabit(state: FakeState, overrides: Partial<Habit> = {}): Habit {
  const habit: Habit = {
    id: HABIT_ID,
    ownerId: OWNER,
    name: "Ler 30 min",
    areaId: "area-1",
    cadence: "daily",
    targetPerWeek: 7,
    active: true,
    sort: 0,
    ...overrides,
  };
  state.habits.push(habit);
  return habit;
}

function seedTask(state: FakeState, overrides: Partial<Task> = {}): Task {
  const task: Task = {
    id: TASK_ID,
    ownerId: OWNER,
    title: "Revisar SQL",
    notes: null,
    areaId: null,
    energy: "media",
    status: "foco",
    priority: "p1",
    dueOn: null,
    postponedCount: 0,
    completedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
  state.tasks.push(task);
  return task;
}

function setup(
  state: FakeState = createFakeState(),
  patch?: (repos: WriteToolRepos) => void,
) {
  const tokens = [makeToken(), READ_ONLY];
  const mcp = createMcpMemory(tokens);
  const { repos: domainRepos } = createFakeRepos(state);
  const writeRepos: WriteToolRepos = {
    ...(domainRepos as Repositories),
    mcp: mcp.repo,
  };
  patch?.(writeRepos);
  const handler = createMcpHandler({
    repos: mcp.repo,
    tokenSecret: SECRET,
    now: () => NOW,
    tools: createWriteTools({ repos: writeRepos, now: () => NOW }),
  });
  return { state, audits: mcp.audits, handler };
}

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

interface RpcResponse<T = Record<string, unknown>> {
  status: number;
  body: {
    result?: { content: { type: string; text: string }[] };
    error?: { code: number; message: string };
  };
  payload: T;
}

async function callTool<T = Record<string, unknown>>(
  handler: ReturnType<typeof createMcpHandler>,
  token: string,
  name: string,
  args: Record<string, unknown>,
): Promise<RpcResponse<T>> {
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
  const body = (await response.json()) as RpcResponse["body"];
  const text = body.result?.content[0]?.text;
  return {
    status: response.status,
    body,
    payload: (text ? JSON.parse(text) : {}) as T,
  };
}

async function listTools(
  handler: ReturnType<typeof createMcpHandler>,
  token: string,
): Promise<{ name: string; description: string }[]> {
  const response = await handler(
    mcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }, token),
  );
  const body = (await response.json()) as {
    result: { tools: { name: string; description: string }[] };
  };
  return body.result.tools;
}

describe("mcp write tools", () => {
  it("lists the write tools for a write-capable token", async () => {
    const { handler } = setup();
    const names = (await listTools(handler, WRITE_TOKEN)).map((tool) => tool.name).sort();
    expect(names).toEqual([
      "capture",
      "complete_task",
      "create_habit",
      "create_idea",
      "log_habit",
    ]);
  });

  it("forbids write tools for a read-only token (403) and persists nothing", async () => {
    const { handler, state, audits } = setup();
    seedArea(state);

    const denied = await callTool(handler, READ_TOKEN, "capture", {
      text: "Estudar SQL #estudos",
      idempotency_key: "cap-denied",
    });
    expect(denied.status).toBe(403);
    expect(denied.body.error?.message).toContain('scope "write"');
    expect(state.inbox).toHaveLength(0);
    expect(state.xpEvents).toHaveLength(0);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.result).toMatchObject({ outcome: "error", status: 403 });
  });

  it("captures a line into the inbox, parses the grammar, awards XP and audits with the key", async () => {
    const { handler, state, audits } = setup();
    const area = seedArea(state);

    const { status, payload } = await callTool<{
      ok: boolean;
      inboxItemId: string;
      xp: number;
      areaId: string | null;
      dryRun: boolean;
      replayed: boolean;
      draft: {
        rawText: string;
        text: string;
        energy: string;
        dueOn: string;
        areaSlug: string;
      };
    }>(handler, WRITE_TOKEN, "capture", {
      text: "Estudar SQL #estudos !alta /hoje",
      idempotency_key: "cap-1",
    });

    expect(status).toBe(200);
    expect(payload.ok).toBe(true);
    expect(payload.dryRun).toBe(false);
    expect(payload.replayed).toBe(false);
    expect(payload.xp).toBe(1);
    expect(payload.areaId).toBe(area.id);
    expect(payload.draft.text).toBe("Estudar SQL");
    expect(payload.draft.energy).toBe("alta");
    expect(payload.draft.dueOn).toBe("2026-12-20");

    expect(state.inbox).toHaveLength(1);
    expect(state.inbox[0]).toMatchObject({
      id: payload.inboxItemId,
      ownerId: OWNER,
      rawText: "Estudar SQL #estudos !alta /hoje",
      areaId: area.id,
      status: "pending",
    });
    expect(state.xpEvents).toHaveLength(1);
    expect(state.xpEvents[0]).toMatchObject({
      kind: "capture",
      points: 1,
      refId: payload.inboxItemId,
    });

    const keyed = audits.filter((row) => row.idempotencyKey === "cap-1");
    expect(keyed).toHaveLength(1);
    expect(keyed[0]).toMatchObject({
      tool: "tools/call:capture",
      ownerId: OWNER,
      tokenId: "tok-1",
    });
    expect(keyed[0]?.result).toMatchObject({
      outcome: "ok",
      response: { ok: true, inboxItemId: payload.inboxItemId },
    });
    // The generic per-request audit row is still written alongside the keyed one.
    expect(
      audits.some((row) => row.tool === "tools/call:capture" && !row.idempotencyKey),
    ).toBe(true);
  });

  it("replays the first capture on retry with the same idempotency_key and does not duplicate", async () => {
    const { handler, state, audits } = setup();
    seedArea(state);
    const args = { text: "Ligar para o contador", idempotency_key: "cap-retry" };

    const first = await callTool<{ ok: boolean; inboxItemId: string; replayed: boolean }>(
      handler,
      WRITE_TOKEN,
      "capture",
      args,
    );
    const retry = await callTool<{ ok: boolean; inboxItemId: string; replayed: boolean }>(
      handler,
      WRITE_TOKEN,
      "capture",
      args,
    );

    expect(first.payload.ok).toBe(true);
    expect(retry.payload.ok).toBe(true);
    expect(retry.payload.replayed).toBe(true);
    expect(retry.payload.inboxItemId).toBe(first.payload.inboxItemId);
    expect(state.inbox).toHaveLength(1);
    expect(state.xpEvents).toHaveLength(1);
    expect(audits.filter((row) => row.idempotencyKey === "cap-retry")).toHaveLength(1);

    const other = await callTool<{ inboxItemId: string }>(
      handler,
      WRITE_TOKEN,
      "capture",
      {
        text: "Ligar para o contador",
        idempotency_key: "cap-other",
      },
    );
    expect(other.payload.inboxItemId).not.toBe(first.payload.inboxItemId);
    expect(state.inbox).toHaveLength(2);
  });

  it("answers 409 when the same idempotency_key carries a different payload", async () => {
    const { handler, state, audits } = setup();
    seedArea(state);
    const key = "cap-conflict";

    const first = await callTool<{ ok: boolean; inboxItemId: string }>(
      handler,
      WRITE_TOKEN,
      "capture",
      { text: "Texto original", idempotency_key: key },
    );
    expect(first.payload.ok).toBe(true);
    expect(state.inbox).toHaveLength(1);

    const conflict = await callTool(handler, WRITE_TOKEN, "capture", {
      text: "Texto DIFERENTE",
      idempotency_key: key,
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error?.code).toBe(-32009);
    expect(conflict.body.error?.message).toContain(key);
    expect(state.inbox).toHaveLength(1);

    const replay = await callTool<{
      ok: boolean;
      replayed: boolean;
      inboxItemId: string;
    }>(handler, WRITE_TOKEN, "capture", {
      text: "Texto original",
      idempotency_key: key,
    });
    expect(replay.status).toBe(200);
    expect(replay.payload.replayed).toBe(true);
    expect(replay.payload.inboxItemId).toBe(first.payload.inboxItemId);
    expect(state.inbox).toHaveLength(1);

    const keyed = audits.filter((row) => row.idempotencyKey === key);
    expect(keyed).toHaveLength(1);
    const keyedRow = keyed[0];
    expect(keyedRow?.requestHash).toMatch(/^[0-9a-f]{64}$/);
    expect(keyedRow?.resultSummary).toMatchObject({ ok: true, dryRun: false });
    const conflictAudit = audits.find(
      (row) =>
        row.idempotencyKey === null &&
        row.result &&
        (row.result as { status?: number }).status === 409,
    );
    expect(conflictAudit).toBeDefined();
  });

  it("releases the key on a mid-way failure so the retry succeeds", async () => {
    let attempts = 0;
    const { handler, state, audits } = setup(createFakeState(), (repos) => {
      const create = repos.inbox.create.bind(repos.inbox);
      repos.inbox = {
        ...repos.inbox,
        async create(item) {
          attempts += 1;
          if (attempts === 1) throw new Error("boom");
          return create(item);
        },
      };
    });
    seedArea(state);

    const failed = await callTool(handler, WRITE_TOKEN, "capture", {
      text: "Retry após falha",
      idempotency_key: "cap-fail",
    });
    expect(failed.payload.ok).not.toBe(true);
    expect(state.inbox).toHaveLength(0);
    expect(audits.some((row) => row.idempotencyKey === "cap-fail")).toBe(false);

    const retry = await callTool<{ ok: boolean; replayed: boolean }>(
      handler,
      WRITE_TOKEN,
      "capture",
      { text: "Retry após falha", idempotency_key: "cap-fail" },
    );
    expect(retry.status).toBe(200);
    expect(retry.payload).toMatchObject({ ok: true, replayed: false });
    expect(state.inbox).toHaveLength(1);
    expect(audits.filter((row) => row.idempotencyKey === "cap-fail")).toHaveLength(1);
  });

  it("rejects reusing an idempotency_key across different tools", async () => {
    const { handler, state } = setup();
    seedArea(state);
    await callTool(handler, WRITE_TOKEN, "capture", {
      text: "Captura",
      idempotency_key: "shared-key",
    });
    const idea = await callTool<{ ok: boolean; error: { code: string } }>(
      handler,
      WRITE_TOKEN,
      "create_idea",
      { title: "Ideia", idempotency_key: "shared-key" },
    );
    expect(idea.payload.ok).toBe(false);
    expect(idea.payload.error.code).toBe("idempotency_conflict");
    expect(state.ideas).toHaveLength(0);
  });

  it("dry_run validates capture without persisting and does not claim the key", async () => {
    const { handler, state, audits } = setup();
    const area = seedArea(state);

    const dry = await callTool<{
      ok: boolean;
      dryRun: boolean;
      inboxItemId: string | null;
      xp: number;
      areaId: string | null;
      draft: { text: string; energy: string };
    }>(handler, WRITE_TOKEN, "capture", {
      text: "Planejar semana #estudos !media /semana",
      idempotency_key: "cap-dry",
      dry_run: true,
    });

    expect(dry.payload).toMatchObject({
      ok: true,
      dryRun: true,
      inboxItemId: null,
      xp: 0,
      areaId: area.id,
    });
    expect(dry.payload.draft).toMatchObject({ text: "Planejar semana", energy: "media" });
    expect(state.inbox).toHaveLength(0);
    expect(state.xpEvents).toHaveLength(0);
    expect(audits.some((row) => row.idempotencyKey === "cap-dry")).toBe(false);
    const dryAudit = audits.find(
      (row) => row.tool === "tools/call:capture" && row.dryRun === true,
    );
    expect(dryAudit).toBeDefined();
    expect(dryAudit?.idempotencyKey).toBeNull();
    expect(dryAudit?.resultSummary).toMatchObject({
      ok: true,
      dryRun: true,
      inboxItemId: null,
    });
    expect(dryAudit?.result).toMatchObject({ outcome: "ok", status: 200 });

    const real = await callTool<{ inboxItemId: string }>(
      handler,
      WRITE_TOKEN,
      "capture",
      {
        text: "Planejar semana #estudos !media /semana",
        idempotency_key: "cap-dry",
      },
    );
    expect(real.payload.inboxItemId).toBeTruthy();
    expect(state.inbox).toHaveLength(1);
  });

  it("complete_task completes, awards priority XP plus comeback and does not duplicate on retry", async () => {
    const { handler, state, audits } = setup();
    const task = seedTask(state, { postponedCount: 3, priority: "p1" });

    const first = await callTool<{
      ok: boolean;
      taskId: string;
      status: string;
      xp: number;
      replayed: boolean;
    }>(handler, WRITE_TOKEN, "complete_task", {
      task_id: task.id,
      idempotency_key: "done-1",
    });

    expect(first.payload).toMatchObject({
      ok: true,
      taskId: task.id,
      status: "concluida",
      replayed: false,
    });
    // p1 completion (15) + comeback achievement (20)
    expect(first.payload.xp).toBe(35);
    expect(state.tasks[0]?.status).toBe("concluida");
    expect(state.xpEvents.map((event) => event.kind)).toEqual([
      "task_completed",
      "achievement",
    ]);
    expect(state.achievements.map((record) => record.code)).toEqual(["comeback"]);

    const retry = await callTool<{
      ok: boolean;
      taskId: string;
      xp: number;
      replayed: boolean;
    }>(handler, WRITE_TOKEN, "complete_task", {
      task_id: task.id,
      idempotency_key: "done-1",
    });

    expect(retry.payload).toMatchObject({
      ok: true,
      taskId: task.id,
      xp: 35,
      replayed: true,
    });
    expect(state.xpEvents).toHaveLength(2);
    expect(state.achievements).toHaveLength(1);
    expect(audits.filter((row) => row.idempotencyKey === "done-1")).toHaveLength(1);
  });

  it("complete_task dry_run validates without touching the task or XP", async () => {
    const { handler, state } = setup();
    const task = seedTask(state, { priority: "p2" });

    const dry = await callTool<{
      ok: boolean;
      dryRun: boolean;
      taskId: string;
      status: string;
      xp: number;
      wouldAwardXp: number;
      wouldUnlockComeback: boolean;
    }>(handler, WRITE_TOKEN, "complete_task", {
      task_id: task.id,
      idempotency_key: "done-dry",
      dry_run: true,
    });

    expect(dry.payload).toMatchObject({
      ok: true,
      dryRun: true,
      taskId: task.id,
      status: "concluida",
      xp: 0,
      wouldAwardXp: 10,
      wouldUnlockComeback: false,
    });
    expect(state.tasks[0]?.status).toBe("foco");
    expect(state.tasks[0]?.completedAt).toBeNull();
    expect(state.xpEvents).toHaveLength(0);
  });

  it("complete_task reports not_found for unknown and foreign tasks", async () => {
    const { handler, state } = setup();
    seedTask(state, { id: FOREIGN_TASK_ID, ownerId: "someone-else" });

    const missing = await callTool<{ ok: boolean; error: { code: string } }>(
      handler,
      WRITE_TOKEN,
      "complete_task",
      {
        task_id: "11111111-1111-4111-8111-111111111111",
        idempotency_key: "done-missing",
      },
    );
    expect(missing.payload).toMatchObject({
      ok: false,
      error: { code: "not_found", message: "task_not_found" },
    });

    const foreign = await callTool<{ ok: boolean; error: { code: string } }>(
      handler,
      WRITE_TOKEN,
      "complete_task",
      { task_id: FOREIGN_TASK_ID, idempotency_key: "done-foreign" },
    );
    expect(foreign.payload).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(state.tasks[0]?.status).toBe("foco");
  });

  it("create_idea persists with area and kind, retries idempotently and validates area", async () => {
    const { handler, state, audits } = setup();
    const area = seedArea(state);

    const first = await callTool<{
      ok: boolean;
      ideaId: string;
      title: string;
      areaId: string | null;
      kind: string;
      status: string;
      replayed: boolean;
    }>(handler, WRITE_TOKEN, "create_idea", {
      title: "App de notas por voz",
      body: "Transcreve e organiza",
      area_slug: "estudos",
      kind: "produto",
      idempotency_key: "idea-1",
    });

    expect(first.payload).toMatchObject({
      ok: true,
      title: "App de notas por voz",
      areaId: area.id,
      kind: "produto",
      status: "incubating",
      replayed: false,
    });
    expect(state.ideas).toHaveLength(1);
    expect(state.ideas[0]).toMatchObject({
      id: first.payload.ideaId,
      ownerId: OWNER,
      body: "Transcreve e organiza",
      areaId: area.id,
      kind: "produto",
      status: "incubating",
    });

    const retry = await callTool<{ ok: boolean; ideaId: string; replayed: boolean }>(
      handler,
      WRITE_TOKEN,
      "create_idea",
      {
        title: "App de notas por voz",
        body: "Transcreve e organiza",
        area_slug: "estudos",
        kind: "produto",
        idempotency_key: "idea-1",
      },
    );
    expect(retry.payload).toMatchObject({
      ok: true,
      ideaId: first.payload.ideaId,
      replayed: true,
    });
    expect(state.ideas).toHaveLength(1);
    expect(audits.filter((row) => row.idempotencyKey === "idea-1")).toHaveLength(1);

    const unknownArea = await callTool<{ ok: boolean; error: { code: string } }>(
      handler,
      WRITE_TOKEN,
      "create_idea",
      {
        title: "Sem area",
        area_slug: "nao-existe",
        idempotency_key: "idea-unknown-area",
      },
    );
    expect(unknownArea.payload).toMatchObject({
      ok: false,
      error: { code: "not_found", message: "area_not_found" },
    });
    expect(state.ideas).toHaveLength(1);
  });

  it("create_idea dry_run validates without persisting", async () => {
    const { handler, state } = setup();
    seedArea(state);

    const dry = await callTool<{
      ok: boolean;
      dryRun: boolean;
      ideaId: string | null;
      title: string;
      kind: string;
    }>(handler, WRITE_TOKEN, "create_idea", {
      title: "Curso de inglês",
      dry_run: true,
      idempotency_key: "idea-dry",
    });

    expect(dry.payload).toMatchObject({
      ok: true,
      dryRun: true,
      ideaId: null,
      title: "Curso de inglês",
      kind: "outro",
    });
    expect(state.ideas).toHaveLength(0);
  });

  it("log_habit creates one habit_log with habit_done XP, no-ops a same-day repeat and replays the key", async () => {
    const { handler, state, audits } = setup();
    seedHabit(state);

    const first = await callTool<{
      ok: boolean;
      habitId: string;
      habitName: string;
      slug: string;
      onDate: string;
      created: boolean;
      alreadyDone: boolean;
      xp: number;
      replayed: boolean;
    }>(handler, WRITE_TOKEN, "log_habit", {
      habit_id: HABIT_ID,
      idempotency_key: "log-habit-1",
    });
    expect(first.payload).toMatchObject({
      ok: true,
      dryRun: false,
      replayed: false,
      habitId: HABIT_ID,
      habitName: "Ler 30 min",
      slug: "ler-30-min",
      onDate: "2026-12-20",
      created: true,
      alreadyDone: false,
      xp: 5,
    });
    expect(state.habitLogs).toHaveLength(1);
    expect(state.habitLogs[0]).toMatchObject({
      ownerId: OWNER,
      habitId: HABIT_ID,
      onDate: "2026-12-20",
      done: true,
    });
    expect(state.xpEvents).toHaveLength(1);
    expect(state.xpEvents[0]).toMatchObject({
      kind: "habit_done",
      points: 5,
      refId: HABIT_ID,
      onDate: "2026-12-20",
    });

    // Same day with a fresh key: 1×/day no-op — no second log, no extra XP.
    const sameDay = await callTool<{
      ok: boolean;
      created: boolean;
      alreadyDone: boolean;
      xp: number;
      replayed: boolean;
    }>(handler, WRITE_TOKEN, "log_habit", {
      habit_id: HABIT_ID,
      idempotency_key: "log-habit-2",
    });
    expect(sameDay.payload).toMatchObject({
      ok: true,
      created: false,
      alreadyDone: true,
      xp: 0,
      replayed: false,
    });
    expect(state.habitLogs).toHaveLength(1);
    expect(state.xpEvents).toHaveLength(1);

    // Same key replayed: stored response, still one log and one XP event.
    const replay = await callTool<{
      ok: boolean;
      habitId: string;
      created: boolean;
      xp: number;
      replayed: boolean;
    }>(handler, WRITE_TOKEN, "log_habit", {
      habit_id: HABIT_ID,
      idempotency_key: "log-habit-1",
    });
    expect(replay.payload).toMatchObject({
      ok: true,
      habitId: HABIT_ID,
      created: true,
      xp: 5,
      replayed: true,
    });
    expect(state.habitLogs).toHaveLength(1);
    expect(state.xpEvents).toHaveLength(1);
    expect(audits.filter((row) => row.idempotencyKey === "log-habit-1")).toHaveLength(1);
  });

  it("log_habit dry_run does not persist, resolves habit_slug and refuses foreign or ambiguous habits", async () => {
    const { handler, state } = setup();
    seedHabit(state);
    seedHabit(state, {
      id: FOREIGN_HABIT_ID,
      ownerId: "owner-2",
      name: "Hábito alheio",
      sort: 1,
    });
    seedHabit(state, {
      id: "44444444-4444-4444-8444-444444444445",
      name: "Ler 30 min",
      sort: 2,
    });

    const dry = await callTool<{
      ok: boolean;
      dryRun: boolean;
      habitId: string;
      slug: string;
      onDate: string;
      created: boolean;
      xp: number;
      wouldAwardXp: number;
    }>(handler, WRITE_TOKEN, "log_habit", {
      habit_slug: "ler-30-min",
      idempotency_key: "log-dry",
      dry_run: true,
    });
    // Two of the owner's habits share the slug "ler-30-min" → ambiguous.
    expect(dry.payload).toMatchObject({
      ok: false,
      error: { code: "invalid_input", message: "ambiguous_habit_slug" },
    });

    state.habits.pop();
    const dryOk = await callTool<{
      ok: boolean;
      dryRun: boolean;
      habitId: string;
      slug: string;
      onDate: string;
      created: boolean;
      xp: number;
      wouldAwardXp: number;
    }>(handler, WRITE_TOKEN, "log_habit", {
      habit_slug: "ler-30-min",
      idempotency_key: "log-dry",
      dry_run: true,
    });
    expect(dryOk.payload).toMatchObject({
      ok: true,
      dryRun: true,
      habitId: HABIT_ID,
      slug: "ler-30-min",
      onDate: "2026-12-20",
      created: true,
      xp: 0,
      wouldAwardXp: 5,
    });
    expect(state.habitLogs).toHaveLength(0);
    expect(state.xpEvents).toHaveLength(0);

    // dry_run did not claim the key: the real call with the same key persists.
    const real = await callTool<{
      ok: boolean;
      dryRun: boolean;
      habitId: string;
      created: boolean;
      xp: number;
      replayed: boolean;
    }>(handler, WRITE_TOKEN, "log_habit", {
      habit_slug: "ler-30-min",
      idempotency_key: "log-dry",
    });
    expect(real.payload).toMatchObject({
      ok: true,
      dryRun: false,
      habitId: HABIT_ID,
      created: true,
      xp: 5,
      replayed: false,
    });
    expect(state.habitLogs).toHaveLength(1);

    // Another owner's habit (by id or slug) is invisible.
    const foreign = await callTool<{
      ok: boolean;
      error: { code: string; message: string };
    }>(handler, WRITE_TOKEN, "log_habit", {
      habit_id: FOREIGN_HABIT_ID,
      idempotency_key: "log-foreign",
    });
    expect(foreign.payload).toMatchObject({
      ok: false,
      error: { code: "not_found", message: "habit_not_found" },
    });
    const foreignSlug = await callTool<{ ok: boolean; error: { code: string } }>(
      handler,
      WRITE_TOKEN,
      "log_habit",
      { habit_slug: "habito-alheio", idempotency_key: "log-foreign-slug" },
    );
    expect(foreignSlug.payload).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });

    const unknown = await callTool<{ ok: boolean; error: { code: string } }>(
      handler,
      WRITE_TOKEN,
      "log_habit",
      { habit_slug: "nao-existe", idempotency_key: "log-unknown" },
    );
    expect(unknown.payload).toMatchObject({ ok: false, error: { code: "not_found" } });

    const both = await callTool<{ ok: boolean; error: { code: string } }>(
      handler,
      WRITE_TOKEN,
      "log_habit",
      { habit_id: HABIT_ID, habit_slug: "ler-30-min", idempotency_key: "log-both" },
    );
    expect(both.payload).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(state.habitLogs).toHaveLength(1);
    expect(state.xpEvents).toHaveLength(1);
  });

  it("create_habit persists with area and cadence, honors dry_run and replays the key", async () => {
    const { handler, state } = setup();
    const area = seedArea(state);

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
    }>(handler, WRITE_TOKEN, "create_habit", {
      title: "Correr",
      area_slug: "estudos",
      cadence: "weekly",
      target_per_week: 3,
      idempotency_key: "habit-create-1",
      dry_run: true,
    });
    expect(dry.payload).toMatchObject({
      ok: true,
      dryRun: true,
      habitId: null,
      title: "Correr",
      slug: "correr",
      areaId: area.id,
      cadence: "weekly",
      targetPerWeek: 3,
      active: true,
    });
    expect(state.habits).toHaveLength(0);

    const created = await callTool<{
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
      sort: number;
    }>(handler, WRITE_TOKEN, "create_habit", {
      title: "Correr",
      area_slug: "estudos",
      cadence: "weekly",
      target_per_week: 3,
      idempotency_key: "habit-create-1",
    });
    expect(created.payload).toMatchObject({
      ok: true,
      dryRun: false,
      replayed: false,
      title: "Correr",
      slug: "correr",
      areaId: area.id,
      cadence: "weekly",
      targetPerWeek: 3,
      active: true,
      sort: 0,
    });
    expect(created.payload.habitId).toMatch(/^[0-9a-f-]{36}$/);
    expect(state.habits).toHaveLength(1);
    expect(state.habits[0]).toMatchObject({
      id: created.payload.habitId,
      ownerId: OWNER,
      name: "Correr",
      areaId: area.id,
      cadence: "weekly",
      targetPerWeek: 3,
      active: true,
      sort: 0,
    });

    const replay = await callTool<{
      ok: boolean;
      habitId: string;
      replayed: boolean;
    }>(handler, WRITE_TOKEN, "create_habit", {
      title: "Correr",
      area_slug: "estudos",
      cadence: "weekly",
      target_per_week: 3,
      idempotency_key: "habit-create-1",
    });
    expect(replay.payload).toMatchObject({
      ok: true,
      habitId: created.payload.habitId,
      replayed: true,
    });
    expect(state.habits).toHaveLength(1);

    const daily = await callTool<{
      ok: boolean;
      habitId: string;
      areaId: string | null;
      cadence: string;
      targetPerWeek: number;
      sort: number;
    }>(handler, WRITE_TOKEN, "create_habit", {
      title: "Meditar",
      idempotency_key: "habit-create-2",
    });
    expect(daily.payload).toMatchObject({
      ok: true,
      areaId: null,
      cadence: "daily",
      targetPerWeek: 7,
      sort: 1,
    });
    expect(state.habits).toHaveLength(2);

    const badArea = await callTool<{
      ok: boolean;
      error: { code: string; message: string };
    }>(handler, WRITE_TOKEN, "create_habit", {
      title: "Sem area",
      area_slug: "nao-existe",
      idempotency_key: "habit-bad-area",
    });
    expect(badArea.payload).toMatchObject({
      ok: false,
      error: { code: "not_found", message: "area_not_found" },
    });

    const noTitle = await callTool<{ ok: boolean; error: { code: string } }>(
      handler,
      WRITE_TOKEN,
      "create_habit",
      { title: "   ", idempotency_key: "habit-no-title" },
    );
    expect(noTitle.payload).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    expect(state.habits).toHaveLength(2);
  });

  it("rejects invalid arguments with invalid_input and field errors", async () => {
    const { handler, state } = setup();
    const missingKey = await callTool<{
      ok: boolean;
      error: { code: string; fieldErrors?: Record<string, string[]> };
    }>(handler, WRITE_TOKEN, "capture", { text: "Sem chave" });
    expect(missingKey.payload).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    expect(missingKey.payload.error.fieldErrors?.idempotency_key).toBeDefined();

    const badUuid = await callTool<{ ok: boolean; error: { code: string } }>(
      handler,
      WRITE_TOKEN,
      "complete_task",
      { task_id: "not-a-uuid", idempotency_key: "bad-uuid" },
    );
    expect(badUuid.payload).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });

    const emptyTitle = await callTool<{ ok: boolean; error: { code: string } }>(
      handler,
      WRITE_TOKEN,
      "create_idea",
      { title: "   ", idempotency_key: "empty-title" },
    );
    expect(emptyTitle.payload).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    expect(state.inbox).toHaveLength(0);
    expect(state.ideas).toHaveLength(0);
  });
});
