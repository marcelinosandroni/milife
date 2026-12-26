import { describe, expect, it } from "vitest";
import type { Area } from "@/lib/domain/areas";
import type { Idea } from "@/lib/domain/ideas";
import type { AuditEntry, McpRepo, McpToken, NewAuditEntry } from "@/lib/domain/ports";
import type { Task } from "@/lib/domain/tasks";
import { createMcpHandler } from "@/lib/mcp/server";
import { hashMcpToken } from "@/lib/mcp/token";
import { createMcpReadTools, MCP_READ_TOOL_NAMES } from "@/lib/mcp/tools";
import { createFakeRepos, createFakeState, type FakeState } from "./helpers/fake-repos";

const SECRET = "areas-unit-secret";
const OWNER_A = "00000000-0000-4000-8000-0000000000a1";
const OWNER_B = "00000000-0000-4000-8000-0000000000b2";
const TOKEN_A = "mlf_areas_a";
const TOKEN_B = "mlf_areas_b";
const NOW = new Date("2026-12-20T15:00:00.000Z");

const IDS = {
  trabalho: "00000000-0000-4000-8000-000000000101",
  bees: "00000000-0000-4000-8000-000000000102",
  ntt: "00000000-0000-4000-8000-000000000103",
  consultoria: "00000000-0000-4000-8000-000000000104",
  beesConsultoria: "00000000-0000-4000-8000-000000000105",
  foreign: "00000000-0000-4000-8000-000000000201",
} as const;

function makeArea(
  id: string,
  ownerId: string,
  slug: string,
  parentId: string | null,
  sort: number,
): Area {
  return {
    id,
    ownerId,
    parentId,
    slug,
    namePt: slug,
    nameEn: slug,
    intentionPt: `Intenção ${slug}`,
    intentionEn: `Intention ${slug}`,
    pulse: "estavel",
    sort,
  };
}

let seq = 0;
function makeTask(overrides: Partial<Task>): Task {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(2000 + seq).padStart(12, "0")}`,
    ownerId: OWNER_A,
    title: `Task ${seq}`,
    notes: null,
    areaId: null,
    energy: "media",
    status: "pendente",
    priority: null,
    dueOn: null,
    postponedCount: 0,
    completedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function seed(state: FakeState) {
  state.areas.push(
    makeArea(IDS.trabalho, OWNER_A, "trabalho", null, 1),
    makeArea(IDS.bees, OWNER_A, "bees", IDS.trabalho, 1),
    makeArea(IDS.ntt, OWNER_A, "ntt", IDS.trabalho, 2),
    makeArea(IDS.consultoria, OWNER_A, "consultoria", null, 2),
    makeArea(IDS.beesConsultoria, OWNER_A, "bees", IDS.consultoria, 1),
    makeArea(IDS.foreign, OWNER_B, "outro", null, 1),
  );

  state.tasks.push(
    makeTask({ title: "BEES aberta", areaId: IDS.bees, status: "pendente" }),
    makeTask({
      title: "BEES concluida",
      areaId: IDS.bees,
      status: "concluida",
      completedAt: NOW,
    }),
    makeTask({ title: "NTT aberta", areaId: IDS.ntt, status: "foco", priority: "p1" }),
    makeTask({ title: "Sem area", areaId: null }),
    makeTask({ title: "Foreign", ownerId: OWNER_B, areaId: IDS.foreign }),
  );

  const idea = (overrides: Partial<Idea>): Idea => ({
    id: `00000000-0000-4000-8000-${String(6000 + seq++).padStart(12, "0")}`,
    ownerId: OWNER_A,
    title: "Ideia",
    body: "",
    areaId: null,
    kind: "outro",
    status: "incubating",
    createdAt: NOW,
    ...overrides,
  });
  state.ideas.push(
    idea({ title: "Ideia BEES", areaId: IDS.bees, status: "incubating" }),
    idea({ title: "Ideia NTT", areaId: IDS.ntt, status: "promoted" }),
    idea({ title: "Ideia foreign", ownerId: OWNER_B, areaId: IDS.foreign }),
  );
}

function makeToken(ownerId: string, raw: string, id: string): McpToken {
  return {
    id,
    ownerId,
    name: "unit-read",
    tokenHash: hashMcpToken(raw, SECRET),
    scopes: ["read"],
    revokedAt: null,
    lastUsedAt: null,
    createdAt: NOW,
  };
}

function setup() {
  const state = createFakeState();
  seed(state);
  const tokens = [
    makeToken(OWNER_A, TOKEN_A, "tok-a"),
    makeToken(OWNER_B, TOKEN_B, "tok-b"),
  ];
  let auditSeq = 0;
  const mcp: McpRepo = {
    async findTokenByHash(hash) {
      return tokens.find((token) => token.tokenHash === hash) ?? null;
    },
    async findTokenById(id) {
      return tokens.find((token) => token.id === id) ?? null;
    },
    async listTokens(ownerId) {
      return tokens.filter((token) => token.ownerId === ownerId);
    },
    async createToken(token) {
      return {
        ...token,
        id: "tok-new",
        revokedAt: null,
        lastUsedAt: null,
        createdAt: NOW,
      };
    },
    async revokeToken() {},
    async touchToken() {},
    async recordAudit(entry: NewAuditEntry): Promise<AuditEntry> {
      auditSeq += 1;
      return {
        id: `audit-${auditSeq}`,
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
    },
    async listRecentAudit() {
      return [];
    },
    async findAuditByIdempotencyKey() {
      return null;
    },
  };
  const { repos: base } = createFakeRepos(state);
  const repos = {
    ...base,
    tasks: {
      ...base.tasks,
      list: async (
        filter: {
          ownerId?: string;
          status?: Task["status"];
          areaId?: string;
          energy?: Task["energy"];
          priority?: Task["priority"];
        } = {},
      ) =>
        state.tasks.filter(
          (task) =>
            (filter.ownerId === undefined || task.ownerId === filter.ownerId) &&
            (filter.status === undefined || task.status === filter.status) &&
            (filter.areaId === undefined || task.areaId === filter.areaId) &&
            (filter.energy === undefined || task.energy === filter.energy) &&
            (filter.priority === undefined || task.priority === filter.priority),
        ),
    },
    ideas: {
      ...base.ideas,
      list: async (
        filter: { ownerId?: string; status?: Idea["status"]; areaId?: string } = {},
      ) =>
        state.ideas.filter(
          (idea) =>
            (filter.ownerId === undefined || idea.ownerId === filter.ownerId) &&
            (filter.status === undefined || idea.status === filter.status) &&
            (filter.areaId === undefined || idea.areaId === filter.areaId),
        ),
    },
  };
  const handler = createMcpHandler({
    repos: mcp,
    tokenSecret: SECRET,
    now: () => NOW,
    tools: createMcpReadTools({ repos, now: () => NOW }),
  });
  return { handler };
}

async function callTool<T>(
  handler: ReturnType<typeof createMcpHandler>,
  token: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<{ status: number; payload: T; error?: { code: number; message: string } }> {
  const response = await handler(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }),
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

interface AreaNodePayload {
  id: string;
  slug: string;
  path: string;
  parent_id: string | null;
  counts: { activeTasks: number; completedTasks: number; incubatingIdeas: number };
  children: AreaNodePayload[];
}

function flatten(nodes: AreaNodePayload[]): AreaNodePayload[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}

describe("mcp read tools — list_areas", () => {
  it("is advertised by tools/list in the read registry", async () => {
    expect(MCP_READ_TOOL_NAMES).toContain("list_areas");
    const { handler } = setup();
    const response = await handler(
      new Request("http://localhost/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${TOKEN_A}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {},
        }),
      }),
    );
    const body = (await response.json()) as { result: { tools: { name: string }[] } };
    const names = body.result.tools.map((tool) => tool.name);
    expect(names).toEqual([...MCP_READ_TOOL_NAMES]);
    expect(names).toContain("list_areas");
  });

  it("returns the owner's tree with paths, parent_id and counts, hiding other owners", async () => {
    const { handler } = setup();
    const result = await callTool<{ count: number; areas: AreaNodePayload[] }>(
      handler,
      TOKEN_A,
      "list_areas",
    );

    expect(result.status).toBe(200);
    expect(result.payload.count).toBe(5);
    expect(result.payload.areas.map((node) => node.slug)).toEqual([
      "trabalho",
      "consultoria",
    ]);
    const nodes = flatten(result.payload.areas);
    expect(nodes.map((node) => node.path)).toEqual([
      "trabalho",
      "trabalho/bees",
      "trabalho/ntt",
      "consultoria",
      "consultoria/bees",
    ]);
    expect(nodes.some((node) => node.id === IDS.foreign)).toBe(false);

    const trabalho = nodes.find((node) => node.path === "trabalho");
    expect(trabalho).toMatchObject({
      id: IDS.trabalho,
      slug: "trabalho",
      parent_id: null,
    });
    expect(trabalho?.children.map((child) => child.path)).toEqual([
      "trabalho/bees",
      "trabalho/ntt",
    ]);

    const bees = nodes.find((node) => node.path === "trabalho/bees");
    expect(bees).toMatchObject({
      id: IDS.bees,
      slug: "bees",
      parent_id: IDS.trabalho,
      counts: { activeTasks: 1, completedTasks: 1, incubatingIdeas: 1 },
    });
    const ntt = nodes.find((node) => node.path === "trabalho/ntt");
    expect(ntt?.counts).toEqual({
      activeTasks: 1,
      completedTasks: 0,
      incubatingIdeas: 0,
    });
  });

  it("scopes the tree to the calling token's owner", async () => {
    const { handler } = setup();
    const result = await callTool<{ count: number; areas: AreaNodePayload[] }>(
      handler,
      TOKEN_B,
      "list_areas",
    );
    expect(result.payload.count).toBe(1);
    expect(result.payload.areas).toHaveLength(1);
    expect(result.payload.areas[0]).toMatchObject({
      id: IDS.foreign,
      slug: "outro",
      path: "outro",
      counts: { activeTasks: 1, completedTasks: 0, incubatingIdeas: 1 },
    });
  });
});

describe("mcp read tools — list_tasks area resolution", () => {
  it("filters by a full path or area id inside the owner's tree", async () => {
    const { handler } = setup();
    const byPath = await callTool<{
      total: number;
      tasks: { title: string; areaId: string }[];
      filters: { area: { id: string } | null };
    }>(handler, TOKEN_A, "list_tasks", { area: "trabalho/bees" });
    expect(byPath.status).toBe(200);
    expect(byPath.payload.filters.area?.id).toBe(IDS.bees);
    expect(byPath.payload.tasks.map((task) => task.title).sort()).toEqual([
      "BEES aberta",
      "BEES concluida",
    ]);

    const byId = await callTool<{ tasks: { title: string }[] }>(
      handler,
      TOKEN_A,
      "list_tasks",
      { area: IDS.ntt },
    );
    expect(byId.payload.tasks.map((task) => task.title)).toEqual(["NTT aberta"]);

    const otherBranch = await callTool<{ tasks: { title: string }[]; total: number }>(
      handler,
      TOKEN_A,
      "list_tasks",
      { area: "consultoria/bees" },
    );
    expect(otherBranch.payload.total).toBe(0);
    expect(otherBranch.payload.tasks).toEqual([]);
  });

  it("errors on an ambiguous bare slug listing every matching path", async () => {
    const { handler } = setup();
    const result = await callTool<unknown>(handler, TOKEN_A, "list_tasks", {
      area: "bees",
    });
    expect(result.status).toBe(200);
    expect(result.payload).toEqual({});
    expect(result.error?.message).toContain("Ambiguous area 'bees'");
    expect(result.error?.message).toContain("consultoria/bees");
    expect(result.error?.message).toContain("trabalho/bees");
  });

  it("errors on unknown and foreign areas", async () => {
    const { handler } = setup();
    const unknown = await callTool<unknown>(handler, TOKEN_A, "list_tasks", {
      area: "trabalho/nada",
    });
    expect(unknown.error?.message).toContain("Unknown area: trabalho/nada");

    const foreign = await callTool<unknown>(handler, TOKEN_A, "list_tasks", {
      area: IDS.foreign,
    });
    expect(foreign.error?.message).toContain(`Unknown area: ${IDS.foreign}`);
  });
});
