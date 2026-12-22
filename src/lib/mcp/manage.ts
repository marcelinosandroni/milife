/**
 * HTTP handlers for MCP token management (list / create / revoke / audit).
 *
 * Pure-ish: every I/O goes through the injected `resolveContext`, so unit tests
 * drive the handlers with an in-memory repo and no Supabase. The raw token
 * leaves the server only in the 201 creation response; list, revoke and audit
 * views never include the token hash.
 */

import { z } from "zod";
import type { Id } from "@/lib/domain/kernel";
import type { AuditEntry, McpRepo, McpScope, McpToken } from "@/lib/domain/ports";
import { createRateLimiter, type RateLimiter, type RateLimitRule } from "./rate-limit";
import { issueMcpToken } from "./tokens";

export const MCP_TOKEN_CREATE_RATE_LIMIT: RateLimitRule = {
  limit: 10,
  windowMs: 10 * 60_000,
};
export const MCP_AUDIT_DEFAULT_LIMIT = 20;
export const MCP_AUDIT_MAX_LIMIT = 100;
const BODY_MAX_BYTES = 8_192;

export type McpManageRepos = Pick<
  McpRepo,
  "listTokens" | "listRecentAudit" | "createToken" | "findTokenById" | "revokeToken"
>;

/** Per-request dependencies: who is signed in and which repos serve them. */
export interface McpManageContext {
  ownerId: Id;
  repos: McpManageRepos;
  /** `MCP_TOKEN_SECRET`; null when the deployment has not configured it. */
  secret: string | null;
  now: Date;
}

export type McpManageContextResolver = (
  request: Request,
) => Promise<McpManageContext | null>;

export interface McpManageDeps {
  resolveContext: McpManageContextResolver;
  /** Shared across requests so the create limit survives per-request handlers. */
  rateLimiter?: RateLimiter;
}

/** Public token shape: no hash, no raw token. Dates are ISO strings. */
export interface McpTokenView {
  id: Id;
  name: string;
  scopes: McpScope[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  active: boolean;
}

export interface McpAuditView {
  id: Id;
  tool: string;
  tokenId: Id | null;
  createdAt: string;
}

export function toTokenView(token: McpToken): McpTokenView {
  return {
    id: token.id,
    name: token.name,
    scopes: [...token.scopes],
    createdAt: token.createdAt.toISOString(),
    lastUsedAt: token.lastUsedAt ? token.lastUsedAt.toISOString() : null,
    revokedAt: token.revokedAt ? token.revokedAt.toISOString() : null,
    active: token.revokedAt === null,
  };
}

export function toAuditView(entry: AuditEntry): McpAuditView {
  return {
    id: entry.id,
    tool: entry.tool,
    tokenId: entry.tokenId,
    createdAt: entry.createdAt.toISOString(),
  };
}

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
} as const;

const jsonResponse = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...headers },
  });

const errorResponse = (
  status: number,
  error: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
) => jsonResponse(status, { error, ...extra }, headers);

const TokenCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  scopes: z
    .array(z.enum(["read", "write"]))
    .min(1)
    .max(2)
    .optional(),
});

/**
 * Same-origin gate for mutations (the route-handler analogue of the Origin
 * check Next applies to Server Actions). Requires `Origin` to match the
 * request host; falls back to `Sec-Fetch-Site` when `Origin` is absent, and
 * fails closed when neither proves same-origin.
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = (forwardedHost ?? request.headers.get("host") ?? url.host)
    .split(",")[0]
    ?.trim();
  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  const fetchSite = request.headers.get("sec-fetch-site");
  return fetchSite === "same-origin" || fetchSite === "same-site";
}

async function readJsonBody(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > BODY_MAX_BYTES) {
    return { ok: false, response: errorResponse(413, "payload_too_large") };
  }
  const text = await request.text();
  if (text.length > BODY_MAX_BYTES) {
    return { ok: false, response: errorResponse(413, "payload_too_large") };
  }
  if (text.trim().length === 0) {
    return { ok: false, response: errorResponse(400, "invalid_json") };
  }
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, response: errorResponse(400, "invalid_json") };
  }
}

/** GET /api/mcp/tokens — the signed-in owner's tokens (active and revoked). */
export const createListTokensHandler = (deps: McpManageDeps) => {
  return async (request: Request): Promise<Response> => {
    try {
      const context = await deps.resolveContext(request);
      if (!context) return errorResponse(401, "unauthorized");

      const tokens = await context.repos.listTokens(context.ownerId);
      return jsonResponse(200, { tokens: tokens.map(toTokenView) });
    } catch {
      return errorResponse(500, "internal_error");
    }
  };
};

/**
 * POST /api/mcp/tokens — creates a token for the signed-in owner.
 * Rate limited per owner; the 201 body carries the raw token exactly once.
 */
export const createCreateTokenHandler = (deps: McpManageDeps) => {
  const rateLimiter = deps.rateLimiter ?? createRateLimiter(MCP_TOKEN_CREATE_RATE_LIMIT);

  return async (request: Request): Promise<Response> => {
    try {
      const context = await deps.resolveContext(request);
      if (!context) return errorResponse(401, "unauthorized");
      if (!isSameOriginRequest(request)) return errorResponse(403, "forbidden");

      const verdict = rateLimiter.check(context.ownerId, context.now.getTime());
      if (!verdict.allowed) {
        return errorResponse(
          429,
          "rate_limited",
          { retryAfterSeconds: verdict.retryAfterSeconds },
          { "retry-after": String(verdict.retryAfterSeconds) },
        );
      }

      const body = await readJsonBody(request);
      if (!body.ok) return body.response;
      const parsed = TokenCreateSchema.safeParse(body.value);
      if (!parsed.success) {
        const fields: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const key = issue.path.length > 0 ? issue.path.join(".") : "body";
          if (!(key in fields)) fields[key] = issue.message;
        }
        return errorResponse(400, "invalid_request", { fields });
      }

      if (!context.secret) {
        return errorResponse(503, "mcp_not_configured");
      }

      const scopes: McpScope[] = parsed.data.scopes
        ? [...new Set(parsed.data.scopes)]
        : ["read"];
      const issued = await issueMcpToken(context.repos, {
        ownerId: context.ownerId,
        name: parsed.data.name,
        scopes,
        secret: context.secret,
      });

      return jsonResponse(201, {
        token: issued.token,
        record: {
          id: issued.id,
          name: issued.name,
          scopes: issued.scopes,
          createdAt: context.now.toISOString(),
          lastUsedAt: null,
          revokedAt: null,
          active: true,
        } satisfies McpTokenView,
      });
    } catch {
      return errorResponse(500, "internal_error");
    }
  };
};

/**
 * DELETE /api/mcp/tokens/:id — revokes one of the signed-in owner's tokens.
 * A token owned by someone else is reported as 404 so ids cannot be probed.
 */
export const createRevokeTokenHandler = (deps: McpManageDeps) => {
  return async (request: Request, id: string): Promise<Response> => {
    try {
      const context = await deps.resolveContext(request);
      if (!context) return errorResponse(401, "unauthorized");
      if (!isSameOriginRequest(request)) return errorResponse(403, "forbidden");
      if (!id) return errorResponse(400, "invalid_request");

      const existing = await context.repos.findTokenById(id);
      if (!existing || existing.ownerId !== context.ownerId) {
        return errorResponse(404, "not_found");
      }

      let revokedAt = existing.revokedAt;
      if (revokedAt === null) {
        await context.repos.revokeToken(id, context.now);
        revokedAt = context.now;
      }
      return jsonResponse(200, {
        token: toTokenView({ ...existing, revokedAt }),
      });
    } catch {
      return errorResponse(500, "internal_error");
    }
  };
};

/** GET /api/mcp/audit?limit=N — most recent tool calls made with the owner's tokens. */
export const createAuditHandler = (deps: McpManageDeps) => {
  return async (request: Request): Promise<Response> => {
    try {
      const context = await deps.resolveContext(request);
      if (!context) return errorResponse(401, "unauthorized");

      const rawLimit = new URL(request.url).searchParams.get("limit");
      const parsedLimit = rawLimit === null ? Number.NaN : Number.parseInt(rawLimit, 10);
      const limit = Number.isFinite(parsedLimit)
        ? Math.min(Math.max(parsedLimit, 1), MCP_AUDIT_MAX_LIMIT)
        : MCP_AUDIT_DEFAULT_LIMIT;

      const entries = await context.repos.listRecentAudit(context.ownerId, limit);
      return jsonResponse(200, { entries: entries.map(toAuditView) });
    } catch {
      return errorResponse(500, "internal_error");
    }
  };
};
