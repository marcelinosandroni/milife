import { describe, expect, it } from "vitest";
import type { Id } from "@/lib/domain/kernel";
import type {
  AuditEntry,
  McpRepo,
  McpToken,
  NewAuditEntry,
  NewMcpToken,
} from "@/lib/domain/ports";
import {
  createAuditHandler,
  createCreateTokenHandler,
  createListTokensHandler,
  createRevokeTokenHandler,
  isSameOriginRequest,
  type McpManageContext,
  type McpTokenView,
} from "@/lib/mcp/manage";
import { createRateLimiter } from "@/lib/mcp/rate-limit";
import { hashMcpToken, MCP_TOKEN_PREFIX } from "@/lib/mcp/token";

/**
 * API contract of `/api/mcp/tokens`, `/api/mcp/tokens/[id]` and `/api/mcp/audit`
 * driven through the pure handlers with an in-memory repo: auth gate, CSRF
 * origin check, owner scoping, one-time raw token display, revoke and rate
 * limit — no network, no Supabase.
 */

const SECRET = "unit-manage-secret";
const NOW = new Date("2026-12-22T12:00:00.000Z");
const OWNER_A: Id = "11111111-1111-4111-8111-111111111111";
const OWNER_B: Id = "22222222-2222-4222-8222-222222222222";
const ORIGIN = "https://milife.test";

interface MemoryStore {
  tokens: McpToken[];
  audits: AuditEntry[];
  repo: McpRepo;
}

let seq = 0;

function createMemoryStore(): MemoryStore {
  const tokens: McpToken[] = [];
  const audits: AuditEntry[] = [];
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
      return tokens
        .filter((token) => token.ownerId === ownerId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },
    async createToken(token: NewMcpToken) {
      seq += 1;
      const created: McpToken = {
        ...token,
        id: token.id ?? `tok-${seq}`,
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
      seq += 1;
      const recorded: AuditEntry = {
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
      audits.push(recorded);
      return recorded;
    },
    async findAuditByIdempotencyKey() {
      return null;
    },
    async listRecentAudit(ownerId, limit) {
      return audits
        .filter((entry) => entry.ownerId === ownerId)
        .slice()
        .reverse()
        .slice(0, limit);
    },
  };
  return { tokens, audits, repo };
}

function tokenFixture(
  overrides: Partial<McpToken> & { id: string; ownerId: Id },
): McpToken {
  return {
    name: overrides.name ?? "fixture",
    tokenHash: hashMcpToken(`mlf_${overrides.id}`, SECRET),
    scopes: ["read"],
    revokedAt: null,
    lastUsedAt: null,
    createdAt: new Date("2026-12-21T10:00:00.000Z"),
    ...overrides,
  };
}

function makeDeps(
  store: MemoryStore,
  options: {
    owner?: Id | null;
    secret?: string | null;
    limiter?: ReturnType<typeof createRateLimiter>;
  } = {},
) {
  const owner = options.owner === undefined ? OWNER_A : options.owner;
  const secret = options.secret === undefined ? SECRET : options.secret;
  const resolveContext = async (): Promise<McpManageContext | null> => {
    if (!owner) return null;
    return { ownerId: owner, repos: store.repo, secret, now: NOW };
  };
  return {
    resolveContext,
    ...(options.limiter ? { rateLimiter: options.limiter } : {}),
  };
}

function request(
  path: string,
  init: {
    method?: string;
    origin?: string | null;
    fetchSite?: string | null;
    body?: unknown;
    rawBody?: string;
  } = {},
): Request {
  const headers: Record<string, string> = { host: "milife.test" };
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  if (init.fetchSite) headers["sec-fetch-site"] = init.fetchSite;
  const method = init.method ?? "GET";
  if (init.body !== undefined || init.rawBody !== undefined) {
    headers["content-type"] = "application/json";
  }
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    body:
      init.rawBody !== undefined
        ? init.rawBody
        : init.body !== undefined
          ? JSON.stringify(init.body)
          : undefined,
  });
}

describe("mcp manage handlers — auth gate", () => {
  it("returns 401 for list, create, revoke and audit without a session", async () => {
    const store = createMemoryStore();
    const deps = makeDeps(store, { owner: null });

    expect((await createListTokensHandler(deps)(request("/api/mcp/tokens"))).status).toBe(
      401,
    );

    const create = await createCreateTokenHandler(deps)(
      request("/api/mcp/tokens", { method: "POST", body: { name: "x" } }),
    );
    expect(create.status).toBe(401);

    const revoke = await createRevokeTokenHandler(deps)(
      request("/api/mcp/tokens/abc", { method: "DELETE" }),
      "abc",
    );
    expect(revoke.status).toBe(401);

    expect((await createAuditHandler(deps)(request("/api/mcp/audit"))).status).toBe(401);
  });
});

describe("mcp manage handlers — CSRF / Origin", () => {
  it("accepts same-origin and rejects cross-origin or unproven mutations", async () => {
    expect(isSameOriginRequest(request("/api/mcp/tokens"))).toBe(true);
    expect(
      isSameOriginRequest(request("/api/mcp/tokens", { origin: "https://evil.test" })),
    ).toBe(false);
    expect(
      isSameOriginRequest(
        request("/api/mcp/tokens", { origin: null, fetchSite: "same-origin" }),
      ),
    ).toBe(true);
    expect(
      isSameOriginRequest(
        request("/api/mcp/tokens", { origin: null, fetchSite: "cross-site" }),
      ),
    ).toBe(false);
    expect(isSameOriginRequest(request("/api/mcp/tokens", { origin: null }))).toBe(false);
  });

  it("returns 403 on create and revoke from another origin, and does not mutate", async () => {
    const store = createMemoryStore();
    const existing = tokenFixture({ id: "tok-a", ownerId: OWNER_A });
    store.tokens.push(existing);
    const deps = makeDeps(store);

    const created = await createCreateTokenHandler(deps)(
      request("/api/mcp/tokens", {
        method: "POST",
        origin: "https://evil.test",
        body: { name: "stolen", scopes: ["write"] },
      }),
    );
    expect(created.status).toBe(403);
    expect(store.tokens).toHaveLength(1);

    const revoked = await createRevokeTokenHandler(deps)(
      request("/api/mcp/tokens/tok-a", { method: "DELETE", origin: "https://evil.test" }),
      "tok-a",
    );
    expect(revoked.status).toBe(403);
    expect(existing.revokedAt).toBeNull();
  });
});

describe("mcp manage handlers — create / list", () => {
  it("creates a token, returns the raw token once and stores only its hash", async () => {
    const store = createMemoryStore();
    const deps = makeDeps(store);

    const response = await createCreateTokenHandler(deps)(
      request("/api/mcp/tokens", {
        method: "POST",
        body: { name: "  Claude Desktop  ", scopes: ["read", "write"] },
      }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { token: string; record: McpTokenView };
    expect(body.token.startsWith(MCP_TOKEN_PREFIX)).toBe(true);
    expect(body.record.name).toBe("Claude Desktop");
    expect(body.record.scopes).toEqual(["read", "write"]);
    expect(body.record.active).toBe(true);
    expect(JSON.stringify(body.record)).not.toContain("tokenHash");
    expect(JSON.stringify(body.record)).not.toContain(body.token);

    expect(store.tokens).toHaveLength(1);
    expect(store.tokens[0]?.tokenHash).toBe(hashMcpToken(body.token, SECRET));
    expect(store.tokens[0]?.ownerId).toBe(OWNER_A);
  });

  it("defaults scopes to read and rejects invalid payloads with 400", async () => {
    const store = createMemoryStore();
    const deps = makeDeps(store);
    const create = createCreateTokenHandler(deps);

    const ok = await create(
      request("/api/mcp/tokens", { method: "POST", body: { name: "só leitura" } }),
    );
    expect(ok.status).toBe(201);
    const okBody = (await ok.json()) as { record: McpTokenView };
    expect(okBody.record.scopes).toEqual(["read"]);

    const blankName = await create(
      request("/api/mcp/tokens", { method: "POST", body: { name: "   " } }),
    );
    expect(blankName.status).toBe(400);

    const badScope = await create(
      request("/api/mcp/tokens", {
        method: "POST",
        body: { name: "x", scopes: ["admin"] },
      }),
    );
    expect(badScope.status).toBe(400);

    const emptyScopes = await create(
      request("/api/mcp/tokens", { method: "POST", body: { name: "x", scopes: [] } }),
    );
    expect(emptyScopes.status).toBe(400);

    const badJson = await create(
      request("/api/mcp/tokens", { method: "POST", rawBody: "{" }),
    );
    expect(badJson.status).toBe(400);

    expect(store.tokens).toHaveLength(1);
  });

  it("returns 503 when MCP_TOKEN_SECRET is not configured", async () => {
    const store = createMemoryStore();
    const deps = makeDeps(store, { secret: null });
    const response = await createCreateTokenHandler(deps)(
      request("/api/mcp/tokens", { method: "POST", body: { name: "x" } }),
    );
    expect(response.status).toBe(503);
    expect(store.tokens).toHaveLength(0);
  });

  it("lists only the signed-in owner's tokens and never exposes token or hash", async () => {
    const store = createMemoryStore();
    const mine = tokenFixture({ id: "tok-a", ownerId: OWNER_A, name: "mine" });
    const revoked = tokenFixture({
      id: "tok-a2",
      ownerId: OWNER_A,
      name: "old",
      revokedAt: new Date("2026-12-21T11:00:00.000Z"),
    });
    const other = tokenFixture({ id: "tok-b", ownerId: OWNER_B, name: "theirs" });
    store.tokens.push(mine, revoked, other);

    const response = await createListTokensHandler(makeDeps(store, { owner: OWNER_A }))(
      request("/api/mcp/tokens"),
    );
    expect(response.status).toBe(200);
    const text = await response.text();
    const body = JSON.parse(text) as { tokens: McpTokenView[] };
    expect(body.tokens.map((token) => token.id).sort()).toEqual(["tok-a", "tok-a2"]);
    expect(body.tokens.find((token) => token.id === "tok-a2")?.active).toBe(false);
    expect(text).not.toContain(mine.tokenHash);
    expect(text).not.toContain(revoked.tokenHash);
    expect(text).not.toContain(other.tokenHash);
    expect(text).not.toContain("tokenHash");
    expect(text).not.toContain(other.name);
  });
});

describe("mcp manage handlers — revoke", () => {
  it("revokes the owner's token, is idempotent and hides foreign tokens with 404", async () => {
    const store = createMemoryStore();
    const mine = tokenFixture({ id: "tok-a", ownerId: OWNER_A });
    const theirs = tokenFixture({ id: "tok-b", ownerId: OWNER_B });
    store.tokens.push(mine, theirs);

    const deps = makeDeps(store, { owner: OWNER_A });
    const revoke = createRevokeTokenHandler(deps);

    const foreign = await revoke(
      request("/api/mcp/tokens/tok-b", { method: "DELETE" }),
      "tok-b",
    );
    expect(foreign.status).toBe(404);
    expect(theirs.revokedAt).toBeNull();

    const missing = await revoke(
      request("/api/mcp/tokens/nope", { method: "DELETE" }),
      "nope",
    );
    expect(missing.status).toBe(404);

    const first = await revoke(
      request("/api/mcp/tokens/tok-a", { method: "DELETE" }),
      "tok-a",
    );
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as { token: McpTokenView };
    expect(firstBody.token.active).toBe(false);
    expect(firstBody.token.revokedAt).toBe(NOW.toISOString());
    expect(mine.revokedAt?.getTime()).toBe(NOW.getTime());
    expect(JSON.stringify(firstBody)).not.toContain(mine.tokenHash);

    const second = await revoke(
      request("/api/mcp/tokens/tok-a", { method: "DELETE" }),
      "tok-a",
    );
    expect(second.status).toBe(200);
  });
});

describe("mcp manage handlers — audit", () => {
  it("returns the owner's recent calls newest-first with the limit applied", async () => {
    const store = createMemoryStore();
    for (const [tool, owner] of [
      ["list_tasks", OWNER_A],
      ["create_task", OWNER_A],
      ["list_ideas", OWNER_B],
      ["complete_task", OWNER_A],
    ] as const) {
      seq += 1;
      store.audits.push({
        id: `audit-${seq}`,
        ownerId: owner,
        tool,
        params: {},
        result: {},
        resultSummary: {},
        tokenId: "tok-a",
        idempotencyKey: null,
        requestHash: null,
        dryRun: false,
        createdAt: NOW,
      });
    }

    const handler = createAuditHandler(makeDeps(store, { owner: OWNER_A }));
    const limited = await handler(request("/api/mcp/audit?limit=2"));
    expect(limited.status).toBe(200);
    const body = (await limited.json()) as { entries: { tool: string }[] };
    expect(body.entries.map((entry) => entry.tool)).toEqual([
      "complete_task",
      "create_task",
    ]);

    const all = await handler(request("/api/mcp/audit?limit=999"));
    const allBody = (await all.json()) as { entries: { tool: string }[] };
    expect(allBody.entries).toHaveLength(3);
    expect(allBody.entries.every((entry) => entry.tool !== "list_ideas")).toBe(true);
  });
});

describe("mcp manage handlers — rate limit on create", () => {
  it("returns 429 with retry-after once the create limit is spent", async () => {
    const store = createMemoryStore();
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    const deps = makeDeps(store, { limiter });
    const create = createCreateTokenHandler(deps);

    const first = await create(
      request("/api/mcp/tokens", { method: "POST", body: { name: "one" } }),
    );
    const second = await create(
      request("/api/mcp/tokens", { method: "POST", body: { name: "two" } }),
    );
    const third = await create(
      request("/api/mcp/tokens", { method: "POST", body: { name: "three" } }),
    );
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(third.status).toBe(429);
    expect(third.headers.get("retry-after")).toBeTruthy();
    expect(store.tokens).toHaveLength(2);
  });
});
