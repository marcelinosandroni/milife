import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import type { AuditEntry, McpRepo, McpToken, NewAuditEntry } from "@/lib/domain/ports";
import { type LocalMcpEndpoint, startLocalMcpEndpoint } from "@/lib/mcp/local-http";
import { createMcpHandler, type McpToolDefinition } from "@/lib/mcp/server";
import { createStdioBridge, parseMcpHeaders, type StdioBridge } from "@/lib/mcp/stdio";
import { hashMcpToken } from "@/lib/mcp/token";

const SECRET = "unit-stdio-secret";
const READ = "mlf_stdio_read";

function memoryRepo(tokens: McpToken[]) {
  const audits: NewAuditEntry[] = [];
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
  return { repo, audits };
}

const token: McpToken = {
  id: "tok-stdio",
  ownerId: "owner-1",
  name: "stdio",
  tokenHash: hashMcpToken(READ, SECRET),
  scopes: ["read"],
  revokedAt: null,
  lastUsedAt: null,
  createdAt: new Date("2026-12-20T12:00:00.000Z"),
};

const echoTool: McpToolDefinition = {
  name: "echo",
  description: "Echo back the text argument.",
  inputSchema: {
    type: "object",
    properties: { text: { type: "string" } },
    required: ["text"],
  },
  scope: "read",
  async handler(args) {
    return { echoed: args.text, owner: "owner-1" };
  },
};

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    if (cleanup) {
      await cleanup();
    }
  }
});

async function startEndpoint(): Promise<LocalMcpEndpoint> {
  const { repo } = memoryRepo([token]);
  const handler = createMcpHandler({
    repos: repo,
    tokenSecret: SECRET,
    tools: [echoTool],
  });
  const endpoint = await startLocalMcpEndpoint(handler);
  cleanups.push(() => endpoint.close());
  return endpoint;
}

async function wireBridge(
  endpoint: string,
  bearer: string,
): Promise<{ bridge: StdioBridge; client: Client }> {
  const bridge = await createStdioBridge({ endpoint, token: bearer });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await bridge.server.connect(serverTransport);
  const client = new Client({ name: "vitest-stdio-client", version: "1.0.0" });
  await client.connect(clientTransport);
  cleanups.push(async () => {
    await client.close().catch(() => undefined);
    await bridge.close();
  });
  return { bridge, client };
}

describe("mcp stdio bridge", () => {
  it("forwards tools/list and tools/call to the HTTP endpoint with Bearer auth", async () => {
    const endpoint = await startEndpoint();
    const { client } = await wireBridge(endpoint.endpoint, READ);

    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name)).toEqual(["echo"]);

    const result = await client.callTool({ name: "echo", arguments: { text: "oi" } });
    const text = (result.content as { type: string; text?: string }[])[0]?.text;
    expect(JSON.parse(text ?? "null")).toEqual({ echoed: "oi", owner: "owner-1" });
  });

  it("surfaces the endpoint's 401 when the token is wrong", async () => {
    const endpoint = await startEndpoint();
    await expect(
      createStdioBridge({ endpoint: endpoint.endpoint, token: "mlf_wrong" }),
    ).rejects.toThrow();
  });

  it("parses extra headers from MILIFE_MCP_HEADERS and rejects malformed values", () => {
    expect(parseMcpHeaders(undefined)).toEqual({});
    expect(parseMcpHeaders("  ")).toEqual({});
    expect(parseMcpHeaders('{"x-vercel-protection-bypass":"abc"}')).toEqual({
      "x-vercel-protection-bypass": "abc",
    });
    expect(() => parseMcpHeaders("not json")).toThrow(RangeError);
    expect(() => parseMcpHeaders('["abc"]')).toThrow(RangeError);
    expect(() => parseMcpHeaders('{"x": 1}')).toThrow(RangeError);
  });

  it("propagates unknown-tool errors from the endpoint", async () => {
    const endpoint = await startEndpoint();
    const { client } = await wireBridge(endpoint.endpoint, READ);
    await expect(client.callTool({ name: "nope", arguments: {} })).rejects.toThrow();
  });
});
