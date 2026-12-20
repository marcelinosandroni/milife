import { describe, expect, it } from "vitest";
import type { McpRepo, McpToken } from "@/lib/domain/ports";
import { authenticateBearer, extractBearerToken, hasScope } from "@/lib/mcp/auth";
import { createRateLimiter } from "@/lib/mcp/rate-limit";
import {
  generateMcpToken,
  hashMcpToken,
  MCP_TOKEN_PREFIX,
  parseMcpScopes,
} from "@/lib/mcp/token";

const SECRET = "test-secret";

function tokenRecord(overrides: Partial<McpToken> = {}): McpToken {
  return {
    id: "token-1",
    ownerId: "owner-1",
    name: "unit",
    tokenHash: hashMcpToken("mlf_raw", SECRET),
    scopes: ["read"],
    revokedAt: null,
    lastUsedAt: null,
    createdAt: new Date("2026-12-20T12:00:00.000Z"),
    ...overrides,
  };
}

function fakeRepo(tokens: McpToken[]): Pick<McpRepo, "findTokenByHash"> {
  return {
    async findTokenByHash(tokenHash) {
      const found = tokens.find(
        (token) => token.tokenHash === tokenHash && token.revokedAt === null,
      );
      return found ?? null;
    },
  };
}

describe("mcp token primitives", () => {
  it("generates an mlf_ token and a 64-hex SHA-256 hash that never contains the raw token", () => {
    const { token, tokenHash } = generateMcpToken(SECRET);
    expect(token.startsWith(MCP_TOKEN_PREFIX)).toBe(true);
    expect(token.length).toBeGreaterThan(40);
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenHash).not.toContain(token);
    expect(hashMcpToken(token, SECRET)).toBe(tokenHash);
  });

  it("peppers the hash with the secret", () => {
    const { token } = generateMcpToken(SECRET);
    expect(hashMcpToken(token, SECRET)).not.toBe(hashMcpToken(token, "other-secret"));
    expect(() => hashMcpToken(token, "")).toThrow(/MCP_TOKEN_SECRET/);
  });

  it("parses scope lists and rejects unknown or empty scopes", () => {
    expect(parseMcpScopes("read")).toEqual(["read"]);
    expect(parseMcpScopes("read, write, read")).toEqual(["read", "write"]);
    expect(() => parseMcpScopes("admin")).toThrow(/Unknown MCP scope/);
    expect(() => parseMcpScopes(" , ")).toThrow(/At least one scope/);
  });
});

describe("mcp bearer authentication", () => {
  it("extracts only well-formed Bearer tokens", () => {
    expect(extractBearerToken("Bearer mlf_abc")).toBe("mlf_abc");
    expect(extractBearerToken("bearer mlf_abc")).toBe("mlf_abc");
    expect(extractBearerToken("Basic abc")).toBeNull();
    expect(extractBearerToken("Bearer ")).toBeNull();
    expect(extractBearerToken(null)).toBeNull();
  });

  it("rejects a missing header with 401 missing_token", async () => {
    const result = await authenticateBearer(null, {
      repos: fakeRepo([tokenRecord()]),
      secret: SECRET,
    });
    expect(result).toEqual({ ok: false, status: 401, reason: "missing_token" });
  });

  it("resolves a live token by hash and rejects unknown or revoked tokens", async () => {
    const live = tokenRecord();
    const revoked = tokenRecord({
      id: "token-2",
      tokenHash: hashMcpToken("mlf_revoked", SECRET),
      revokedAt: new Date("2026-12-20T13:00:00.000Z"),
    });
    const repos = fakeRepo([live, revoked]);
    const ok = await authenticateBearer("Bearer mlf_raw", { repos, secret: SECRET });
    expect(ok.ok).toBe(true);

    const unknown = await authenticateBearer("Bearer mlf_nope", {
      repos,
      secret: SECRET,
    });
    expect(unknown).toEqual({ ok: false, status: 401, reason: "invalid_token" });

    const gone = await authenticateBearer("Bearer mlf_revoked", {
      repos,
      secret: SECRET,
    });
    expect(gone).toEqual({ ok: false, status: 401, reason: "invalid_token" });
  });

  it("checks scopes explicitly", () => {
    expect(hasScope({ scopes: ["read"] }, "read")).toBe(true);
    expect(hasScope({ scopes: ["read"] }, "write")).toBe(false);
    expect(hasScope({ scopes: ["read", "write"] }, "write")).toBe(true);
  });
});

describe("mcp rate limiter", () => {
  it("allows up to the limit inside the window and then reports retry-after", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect(limiter.check("t1", 0).allowed).toBe(true);
    expect(limiter.check("t1", 100).allowed).toBe(true);
    const blocked = limiter.check("t1", 200);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(1);
    // Another key is independent.
    expect(limiter.check("t2", 200).allowed).toBe(true);
    // Window slides: after 1s the first hit expires.
    expect(limiter.check("t1", 1000).allowed).toBe(true);
  });
});
