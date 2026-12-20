/**
 * MCP stdio bridge for milife.
 *
 * Exposes the milife MCP server over stdin/stdout for clients that only speak
 * stdio (`pnpm mcp`, Hermes `command:` entries, desktop MCP clients). Every
 * JSON-RPC request is forwarded to the Streamable HTTP endpoint (`/api/mcp`)
 * with the same opaque Bearer token, so token auth, scopes, rate limiting and
 * `audit_log` stay in one place — the stdio transport is a thin pipe, never a
 * second policy layer.
 *
 * stdout carries only MCP protocol frames; diagnostics must go to stderr.
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";

const DEFAULT_SERVER_INFO = { name: "milife-mcp", version: "0.1.0" } as const;

export interface HttpBridgeOptions {
  /** Full MCP endpoint URL, e.g. `http://localhost:3000/api/mcp`. */
  endpoint: string;
  /** Raw `mlf_...` bearer token. Never logged. */
  token: string;
}

export interface StdioBridgeOptions extends HttpBridgeOptions {
  serverInfo?: { name: string; version: string };
}

export interface StdioBridge {
  client: Client;
  server: Server;
  close(): Promise<void>;
}

/** Connects an MCP SDK client to the Streamable HTTP endpoint with Bearer auth. */
export async function connectHttpClient(options: HttpBridgeOptions): Promise<Client> {
  const client = new Client({
    name: "milife-mcp-stdio",
    version: DEFAULT_SERVER_INFO.version,
  });
  const transport = new StreamableHTTPClientTransport(new URL(options.endpoint), {
    requestInit: {
      headers: { Authorization: `Bearer ${options.token}` },
    },
  });
  await client.connect(transport);
  return client;
}

/**
 * Wires a stdio MCP server to an HTTP MCP client: `tools/list` and
 * `tools/call` are forwarded as-is. The server advertises the tools the
 * endpoint advertises, so scopes are enforced by the endpoint token.
 */
export async function createStdioBridge(
  options: StdioBridgeOptions,
): Promise<StdioBridge> {
  const client = await connectHttpClient(options);
  const server = new Server(options.serverInfo ?? DEFAULT_SERVER_INFO, {
    capabilities: { tools: {} },
  });

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const result = await client.listTools();
    return { tools: result.tools };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      return await client.callTool(request.params);
    } catch (error) {
      if (error instanceof McpError) {
        throw error;
      }
      throw new McpError(
        ErrorCode.InternalError,
        error instanceof Error ? error.message : String(error),
      );
    }
  });

  return {
    client,
    server,
    async close() {
      await server.close().catch(() => undefined);
      await client.close().catch(() => undefined);
    },
  };
}

/** Connects the bridge to process stdin/stdout and resolves when the client closes. */
export async function runStdioBridge(options: StdioBridgeOptions): Promise<void> {
  const bridge = await createStdioBridge(options);
  const transport = new StdioServerTransport();
  await bridge.server.connect(transport);

  await new Promise<void>((resolve) => {
    let closed = false;
    const done = () => {
      if (closed) return;
      closed = true;
      void bridge.close().finally(resolve);
    };
    process.stdin.once("end", done);
    process.stdin.once("close", done);
    process.once("SIGINT", done);
    process.once("SIGTERM", done);
  });
}
