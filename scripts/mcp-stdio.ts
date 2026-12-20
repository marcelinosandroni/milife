#!/usr/bin/env tsx
/**
 * `pnpm mcp` — MCP stdio entrypoint for milife.
 *
 * Bridges stdin/stdout to the Streamable HTTP MCP endpoint (default
 * `http://localhost:3000/api/mcp`) using `MILIFE_MCP_TOKEN` as Bearer.
 *
 *   MILIFE_MCP_URL=http://localhost:3000/api/mcp \
 *   MILIFE_MCP_TOKEN=mlf_... \
 *   pnpm mcp
 *
 * stdout is reserved for MCP protocol frames; every diagnostic goes to stderr.
 */

import { parseMcpHeaders, runStdioBridge } from "../src/lib/mcp/stdio.ts";

const DEFAULT_ENDPOINT = "http://localhost:3000/api/mcp";

function fail(message: string): never {
  console.error(`mcp: ${message}`);
  process.exit(1);
}

async function main(): Promise<void> {
  const endpoint = process.env.MILIFE_MCP_URL?.trim() || DEFAULT_ENDPOINT;
  const token = process.env.MILIFE_MCP_TOKEN?.trim();
  if (!token) {
    fail(
      "MILIFE_MCP_TOKEN is required (create one with `pnpm mcp:token create --name dev --scopes read,write --email <you>` and export it in .env.local)",
    );
  }
  let headers: Record<string, string>;
  try {
    headers = parseMcpHeaders(process.env.MILIFE_MCP_HEADERS);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  try {
    await runStdioBridge({ endpoint, token, headers });
  } catch (error) {
    fail(
      `could not connect to ${endpoint}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

await main();
