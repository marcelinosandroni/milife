/**
 * Node `http` adapter around the Web-standard MCP handler (`McpHttpHandler`).
 *
 * `app/api/mcp/route.ts` receives a `Request` and returns a `Response`; the
 * smoke script and tests need the same handler reachable over real HTTP on an
 * ephemeral localhost port, without booting Next. This is that bridge.
 */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { McpHttpHandler } from "./server.ts";

export interface LocalMcpEndpoint {
  endpoint: string;
  close(): Promise<void>;
}

function toWebRequest(req: IncomingMessage, body: string): Request {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === "string") {
      headers.set(key, value);
    } else if (Array.isArray(value)) {
      headers.set(key, value.join(", "));
    }
  }
  const method = req.method ?? "GET";
  return new Request(`http://127.0.0.1${req.url ?? "/api/mcp"}`, {
    method,
    headers,
    ...(method === "GET" || method === "HEAD" ? {} : { body }),
  });
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function startLocalMcpEndpoint(
  handler: McpHttpHandler,
  options: { host?: string; port?: number } = {},
): Promise<LocalMcpEndpoint> {
  const host = options.host ?? "127.0.0.1";
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const request = toWebRequest(req, await readBody(req));
      const response = await handler(request);
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headers[key] = value;
      });
      res.writeHead(response.status, headers);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: error instanceof Error ? error.message : "internal server error",
        }),
      );
    }
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 0, host, () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        endpoint: `http://${host}:${port}/api/mcp`,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}
