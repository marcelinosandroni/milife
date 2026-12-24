import { describe, expect, it } from "vitest";
import type { AuditEntry, McpRepo, McpToken, NewAuditEntry } from "@/lib/domain/ports";
import { createRateLimiter } from "@/lib/mcp/rate-limit";
import { createMcpHandler, type McpToolDefinition } from "@/lib/mcp/server";
import { hashMcpToken } from "@/lib/mcp/token";

const SECRET = "unit-secret";

function memoryRepo(tokens: McpToken[]) {
  const audits: NewAuditEntry[] = [];
  const touched: string[] = [];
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
        id: token.id ?? "created",
        revokedAt: null,
        lastUsedAt: null,
        createdAt: new Date("2026-12-20T12:00:00.000Z"),
      };
      tokens.push(created);
      return created;
    },
    async revokeToken(id, now) {
      const target = tokens.find((token) => token.id === id);
      if (target) {
        target.revokedAt = now;
      }
    },
    async touchToken(id) {
      touched.push(id);
    },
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
        createdAt: new Date("2026-12-20T12:00:00.000Z"),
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
  return { repo, audits, touched };
}

function makeToken(overrides: Partial<McpToken> = {}): McpToken {
  return {
    id: "tok-1",
    ownerId: "owner-1",
    name: "unit",
    tokenHash: hashMcpToken("mlf_read", SECRET),
    scopes: ["read"],
    revokedAt: null,
    lastUsedAt: null,
    createdAt: new Date("2026-12-20T12:00:00.000Z"),
    ...overrides,
  };
}

const READ = "mlf_read";

function mcpRequest(body: unknown, token?: string, method = "POST"): Request {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return new Request("http://localhost/api/mcp", {
    method,
    headers,
    body: method === "POST" ? JSON.stringify(body) : undefined,
  });
}

const initializeBody = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "vitest", version: "1.0.0" },
  },
};

const listToolsBody = { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} };

describe("mcp streamable http handler", () => {
  it("rejects a request without Bearer with 401 and records nothing", async () => {
    const { repo, audits } = memoryRepo([makeToken()]);
    const handler = createMcpHandler({ repos: repo, tokenSecret: SECRET });
    const response = await handler(mcpRequest(initializeBody));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
    expect(audits).toHaveLength(0);
  });

  it("rejects an unknown token with 401", async () => {
    const { repo } = memoryRepo([makeToken()]);
    const handler = createMcpHandler({ repos: repo, tokenSecret: SECRET });
    const response = await handler(mcpRequest(initializeBody, "mlf_wrong"));
    expect(response.status).toBe(401);
  });

  it("serves initialize and tools/list for a read token and audits each call", async () => {
    const token = makeToken();
    const { repo, audits, touched } = memoryRepo([token]);
    const handler = createMcpHandler({ repos: repo, tokenSecret: SECRET });

    const init = await handler(mcpRequest(initializeBody, READ));
    expect(init.status).toBe(200);
    const initJson = (await init.json()) as {
      result: { serverInfo: { name: string }; capabilities: { tools: unknown } };
    };
    expect(initJson.result.serverInfo.name).toBe("milife-mcp");
    expect(initJson.result.capabilities.tools).toBeDefined();

    const list = await handler(mcpRequest(listToolsBody, READ));
    expect(list.status).toBe(200);
    const listJson = (await list.json()) as { result: { tools: unknown[] } };
    expect(Array.isArray(listJson.result.tools)).toBe(true);

    expect(audits).toHaveLength(2);
    expect(audits.map((entry) => entry.tool)).toEqual(["initialize", "tools/list"]);
    for (const entry of audits) {
      expect(entry.ownerId).toBe("owner-1");
      expect(entry.tokenId).toBe("tok-1");
      const result = entry.result as { outcome: string; durationMs: number };
      expect(result.outcome).toBe("ok");
      expect(typeof result.durationMs).toBe("number");
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    }
    expect(touched).toEqual(["tok-1", "tok-1"]);
  });

  it("rejects a revoked token with 401", async () => {
    const token = makeToken({
      revokedAt: new Date("2026-12-20T13:00:00.000Z"),
    });
    const { repo } = memoryRepo([token]);
    const handler = createMcpHandler({ repos: repo, tokenSecret: SECRET });
    const response = await handler(mcpRequest(listToolsBody, READ));
    expect(response.status).toBe(401);
  });

  it("forbids tools/list without the read scope and audits the failure", async () => {
    const token = makeToken({ scopes: ["write"] });
    const { repo, audits } = memoryRepo([token]);
    const handler = createMcpHandler({ repos: repo, tokenSecret: SECRET });
    const response = await handler(mcpRequest(listToolsBody, READ));
    expect(response.status).toBe(403);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.tool).toBe("tools/list");
    expect(audits[0]?.result).toMatchObject({ outcome: "error" });
  });

  it("dispatches tools/call through the registry with audit and scope check", async () => {
    const token = makeToken({ scopes: ["read", "write"] });
    const { repo, audits } = memoryRepo([token]);
    let calledWith: Record<string, unknown> | null = null;
    const echo: McpToolDefinition = {
      name: "echo",
      description: "Echoes the input",
      inputSchema: { type: "object", properties: { text: { type: "string" } } },
      scope: "read",
      async handler(args) {
        calledWith = args;
        return { echoed: args.text };
      },
    };
    const handler = createMcpHandler({
      repos: repo,
      tokenSecret: SECRET,
      tools: [echo],
    });

    const listed = await handler(mcpRequest(listToolsBody, READ));
    const listedJson = (await listed.json()) as { result: { tools: { name: string }[] } };
    expect(listedJson.result.tools.map((tool) => tool.name)).toEqual(["echo"]);

    const called = await handler(
      mcpRequest(
        {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "echo", arguments: { text: "oi" } },
        },
        READ,
      ),
    );
    expect(called.status).toBe(200);
    expect(calledWith).toEqual({ text: "oi" });
    const calledJson = (await called.json()) as {
      result: { content: { text: string }[] };
    };
    expect(JSON.parse(calledJson.result.content[0]?.text ?? "null")).toEqual({
      echoed: "oi",
    });
    expect(audits.at(-1)?.tool).toBe("tools/call:echo");
  });

  it("answers 405 for non-POST methods", async () => {
    const { repo } = memoryRepo([makeToken()]);
    const handler = createMcpHandler({ repos: repo, tokenSecret: SECRET });
    const response = await handler(mcpRequest(null, READ, "GET"));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });

  it("rate limits after the configured budget", async () => {
    const { repo } = memoryRepo([makeToken()]);
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    const handler = createMcpHandler({
      repos: repo,
      tokenSecret: SECRET,
      rateLimiter: limiter,
    });
    expect((await handler(mcpRequest(listToolsBody, READ))).status).toBe(200);
    const blocked = await handler(mcpRequest(listToolsBody, READ));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeDefined();
  });
});
