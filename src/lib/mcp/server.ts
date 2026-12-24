/**
 * MCP Streamable HTTP core: token auth, simple rate limit, JSON-RPC handling
 * and per-call audit into `audit_log`.
 *
 * Stateless per request (no session id): every POST builds a fresh MCP Server
 * + WebStandard transport with JSON responses. Auth happens before the MCP
 * protocol; the caller must pass a repositories bundle backed by the
 * service-role client, because MCP requests carry no Supabase session.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import type { McpRepo, McpScope, McpToken, NewAuditEntry } from "@/lib/domain/ports";
import { summarizeResult } from "./audit";
import { authenticateBearer, hasScope } from "./auth";
import {
  IDEMPOTENCY_CONFLICT_ERROR_CODE,
  IDEMPOTENCY_CONFLICT_STATUS,
  IdempotencyConflictError,
} from "./idempotency";
import {
  createRateLimiter,
  DEFAULT_MCP_RATE_LIMIT,
  type RateLimiter,
} from "./rate-limit";

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Tool["inputSchema"];
  scope: McpScope;
  handler: (
    args: Record<string, unknown>,
    context: { token: McpToken; ownerId: string },
  ) => Promise<unknown>;
}

export interface McpHandlerDependencies {
  repos: Pick<McpRepo, "findTokenByHash" | "touchToken" | "recordAudit">;
  tokenSecret: string;
  now?: () => Date;
  rateLimiter?: RateLimiter;
  tools?: readonly McpToolDefinition[];
  serverInfo?: { name: string; version: string };
}

export type McpHttpHandler = (request: Request) => Promise<Response>;

const DEFAULT_SERVER_INFO = { name: "milife-mcp", version: "0.1.0" };

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function unauthorized(reason: "missing_token" | "invalid_token"): Response {
  return jsonResponse(
    401,
    {
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32001,
        message:
          reason === "missing_token"
            ? "Unauthorized: missing Bearer token"
            : "Unauthorized: invalid or revoked token",
      },
    },
    { "WWW-Authenticate": 'Bearer realm="milife-mcp"' },
  );
}

function methodNotAllowed(): Response {
  return jsonResponse(
    405,
    { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Method not allowed" } },
    { Allow: "POST" },
  );
}

interface JsonRpcMessage {
  method: string;
  id?: string | number;
  params?: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toMessages(parsed: unknown): JsonRpcMessage[] {
  const raw = Array.isArray(parsed) ? parsed : [parsed];
  return raw.flatMap((item): JsonRpcMessage[] => {
    if (!isRecord(item) || typeof item.method !== "string") {
      return [];
    }
    const params = isRecord(item.params) ? item.params : undefined;
    const id = item.id;
    return [
      {
        method: item.method,
        id: typeof id === "string" || typeof id === "number" ? id : undefined,
        params,
      },
    ];
  });
}

function auditToolName(message: JsonRpcMessage): string {
  if (message.method === "tools/call") {
    const name = message.params?.name;
    return typeof name === "string" && name.length > 0
      ? `tools/call:${name}`
      : "tools/call";
  }
  return message.method;
}

function auditParams(message: JsonRpcMessage): Record<string, unknown> {
  const fields: Record<string, unknown> = { method: message.method };
  if (message.method === "tools/call" && typeof message.params?.name === "string") {
    fields.name = message.params.name;
  }
  return fields;
}

/** True when a `tools/call` message carried `dry_run: true`. */
function auditDryRun(message: JsonRpcMessage): boolean {
  if (message.method !== "tools/call") return false;
  const args = message.params?.arguments;
  return isRecord(args) && args.dry_run === true;
}

function requiredScope(
  message: JsonRpcMessage,
  tools: readonly McpToolDefinition[],
): McpScope | null {
  if (message.method === "tools/list") {
    return "read";
  }
  if (message.method === "tools/call") {
    const name = message.params?.name;
    const tool = tools.find((entry) => entry.name === name);
    return tool?.scope ?? null;
  }
  return null;
}

async function writeAudit(
  repos: McpHandlerDependencies["repos"],
  entry: NewAuditEntry,
): Promise<void> {
  try {
    await repos.recordAudit(entry);
  } catch (error) {
    // Never fail a served MCP call because the audit insert hiccuped.
    console.error("[mcp] failed to record audit_log entry:", error);
  }
}

/**
 * Builds the MCP request handler over injected repositories and token secret.
 * The returned function accepts `Request` and produces `Response`, so it can
 * be wired straight into `app/api/mcp/route.ts` and exercised in tests.
 */
export function createMcpHandler(deps: McpHandlerDependencies): McpHttpHandler {
  const now = deps.now ?? (() => new Date());
  const tools = deps.tools ?? [];
  const serverInfo = deps.serverInfo ?? DEFAULT_SERVER_INFO;
  const rateLimiter =
    deps.rateLimiter ??
    createRateLimiter({
      limit: DEFAULT_MCP_RATE_LIMIT.limit,
      windowMs: DEFAULT_MCP_RATE_LIMIT.windowMs,
    });

  return async function handleMcpRequest(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return methodNotAllowed();
    }

    const auth = await authenticateBearer(request.headers.get("authorization"), {
      repos: deps.repos,
      secret: deps.tokenSecret,
    });
    if (!auth.ok) {
      return unauthorized(auth.reason);
    }
    const { token } = auth;

    const verdict = rateLimiter.check(token.id, Date.now());
    if (!verdict.allowed) {
      return jsonResponse(
        429,
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32002, message: "Rate limit exceeded" },
        },
        { "Retry-After": String(verdict.retryAfterSeconds) },
      );
    }

    try {
      await deps.repos.touchToken(token.id, now());
    } catch (error) {
      console.error("[mcp] failed to update last_used_at:", error);
    }

    const startedAt = Date.now();
    const baseAudit = { ownerId: token.ownerId, tokenId: token.id };
    const state: { toolResults: unknown[]; conflictMessage: string | null } = {
      toolResults: [],
      conflictMessage: null,
    };

    const recordMessages = async (
      messages: readonly JsonRpcMessage[],
      outcome: "ok" | "error",
      status: number,
    ) => {
      const durationMs = Date.now() - startedAt;
      let toolCursor = 0;
      for (const message of messages) {
        const summarySource =
          message.method === "tools/call" ? state.toolResults[toolCursor++] : undefined;
        await writeAudit(deps.repos, {
          ...baseAudit,
          tool: auditToolName(message),
          params: auditParams(message),
          dryRun: auditDryRun(message),
          resultSummary: summarizeResult(summarySource),
          result: { outcome, status, durationMs },
        });
      }
    };

    let bodyText: string;
    try {
      bodyText = await request.text();
    } catch {
      await writeAudit(deps.repos, {
        ...baseAudit,
        tool: "invalid_request",
        params: {},
        result: { outcome: "error", status: 400, durationMs: Date.now() - startedAt },
      });
      return jsonResponse(400, {
        jsonrpc: "2.0",
        id: null,
        error: { code: ErrorCode.ParseError, message: "Parse error: unreadable body" },
      });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(bodyText);
    } catch {
      await writeAudit(deps.repos, {
        ...baseAudit,
        tool: "invalid_request",
        params: {},
        result: { outcome: "error", status: 400, durationMs: Date.now() - startedAt },
      });
      return jsonResponse(400, {
        jsonrpc: "2.0",
        id: null,
        error: { code: ErrorCode.ParseError, message: "Parse error: Invalid JSON" },
      });
    }

    const messages = toMessages(parsed);
    const denied = messages.find((message) => {
      const scope = requiredScope(message, tools);
      return scope !== null && !hasScope(token, scope);
    });
    if (denied) {
      await recordMessages(messages, "error", 403);
      const scope = requiredScope(denied, tools);
      return jsonResponse(403, {
        jsonrpc: "2.0",
        id: denied.id ?? null,
        error: {
          code: -32003,
          message: `Forbidden: token lacks required scope "${scope}"`,
        },
      });
    }

    const server = new Server(serverInfo, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: tools.map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
      })),
    }));
    server.setRequestHandler(CallToolRequestSchema, async (callRequest) => {
      const definition = tools.find((entry) => entry.name === callRequest.params.name);
      if (!definition) {
        throw new McpError(
          ErrorCode.InvalidParams,
          `Unknown tool: ${callRequest.params.name}`,
        );
      }
      if (!hasScope(token, definition.scope)) {
        throw new McpError(
          -32003,
          `Forbidden: token lacks required scope "${definition.scope}"`,
        );
      }
      const args = isRecord(callRequest.params.arguments)
        ? callRequest.params.arguments
        : {};
      let result: unknown;
      try {
        result = await definition.handler(args, {
          token,
          ownerId: token.ownerId,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const code = error instanceof McpError ? error.code : ErrorCode.InternalError;
        state.toolResults.push({ error: { code, message } });
        if (error instanceof IdempotencyConflictError) {
          state.conflictMessage = error.message;
          return { content: [] };
        }
        throw error;
      }
      state.toolResults.push(result);
      return {
        content: [{ type: "text", text: JSON.stringify(result ?? null) }],
      };
    });

    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    try {
      await server.connect(transport);
      const response = await transport.handleRequest(request, { parsedBody: parsed });
      if (state.conflictMessage !== null) {
        const conflictMessage = state.conflictMessage;
        await recordMessages(messages, "error", IDEMPOTENCY_CONFLICT_STATUS);
        const callMessage = messages.find((message) => message.method === "tools/call");
        return jsonResponse(IDEMPOTENCY_CONFLICT_STATUS, {
          jsonrpc: "2.0",
          id: callMessage?.id ?? null,
          error: {
            code: IDEMPOTENCY_CONFLICT_ERROR_CODE,
            message: conflictMessage,
          },
        });
      }
      const outcome = response.status < 400 ? "ok" : "error";
      if (messages.length === 0) {
        await writeAudit(deps.repos, {
          ...baseAudit,
          tool: "invalid_request",
          params: {},
          resultSummary: summarizeResult(state.toolResults[0]),
          result: {
            outcome,
            status: response.status,
            durationMs: Date.now() - startedAt,
          },
        });
      } else {
        await recordMessages(messages, outcome, response.status);
      }
      return response;
    } catch (error) {
      console.error("[mcp] request handling failed:", error);
      await writeAudit(deps.repos, {
        ...baseAudit,
        tool: messages[0] ? auditToolName(messages[0]) : "invalid_request",
        params: messages[0] ? auditParams(messages[0]) : {},
        dryRun: messages[0] ? auditDryRun(messages[0]) : false,
        resultSummary: summarizeResult(state.toolResults[0]),
        result: { outcome: "error", status: 500, durationMs: Date.now() - startedAt },
      });
      return jsonResponse(500, {
        jsonrpc: "2.0",
        id: null,
        error: { code: ErrorCode.InternalError, message: "Internal server error" },
      });
    } finally {
      await transport.close().catch(() => undefined);
    }
  };
}
