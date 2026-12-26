#!/usr/bin/env tsx
/**
 * `pnpm mcp:smoke` — end-to-end smoke for the milife MCP server.
 *
 * Default (no URL/token given): boots the real `/api/mcp` handler in-process on
 * an ephemeral 127.0.0.1 port, mints a short-lived read+write token for the
 * local owner, drives the MCP protocol with the official SDK client and
 * revokes the token afterwards:
 *
 *   initialize -> tools/list -> tools/call today -> tools/call capture
 *
 * Target a running endpoint instead:
 *
 *   MILIFE_MCP_URL=https://<deploy>/api/mcp MILIFE_MCP_TOKEN=mlf_... pnpm mcp:smoke
 *
 * Flags:
 *   --url <url> --token <token>   explicit endpoint/token (overrides env)
 *   --write                       persist the capture (default: dry_run, inbox stays clean)
 *   --owner <uuid|email>          owner for the local ephemeral token
 *   --help
 */

import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import type { RepoClient } from "../src/lib/adapters/supabase/errors.ts";
import { createSupabaseRepos } from "../src/lib/adapters/supabase/index.ts";
import { createAiProvider } from "../src/lib/ai/factory.ts";
import { startLocalMcpEndpoint } from "../src/lib/mcp/local-http.ts";
import { createMcpHandler } from "../src/lib/mcp/server.ts";
import { connectHttpClient, parseMcpHeaders } from "../src/lib/mcp/stdio.ts";
import { issueMcpToken, revokeMcpToken } from "../src/lib/mcp/tokens.ts";
import { createMcpReadTools } from "../src/lib/mcp/tools.ts";
import { createWriteTools } from "../src/lib/mcp/write-tools.ts";
import { parseSupabaseEnv } from "../src/shared/server/supabase-config.ts";

const EXPECTED_TOOLS = [
  "today",
  "list_tasks",
  "list_inbox",
  "list_areas",
  "list_habits",
  "get_insights",
  "weekly_review",
  "ask_assistant",
  "capture",
  "complete_task",
  "create_idea",
  "create_task",
  "update_task",
  "postpone_task",
  "triage_inbox",
  "log_habit",
  "create_habit",
] as const;

const USAGE = `Usage:
  pnpm mcp:smoke [--write] [--owner <uuid|email>]
  MILIFE_MCP_URL=<url> MILIFE_MCP_TOKEN=<token> pnpm mcp:smoke [--write]`;

function fail(message: string): never {
  console.error(`mcp:smoke FAILED: ${message}`);
  process.exit(1);
}

function step(message: string): void {
  console.log(`  ok  ${message}`);
}

interface ToolResultContent {
  type?: string;
  text?: string;
}

function parseToolJson<T>(result: unknown, toolName: string): T {
  const content = (result as { content?: ToolResultContent[] } | undefined)?.content;
  const text = Array.isArray(content)
    ? content.find((item) => item.type === "text" && typeof item.text === "string")?.text
    : undefined;
  if (!text) {
    fail(`tools/call ${toolName} returned no text content`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    fail(`tools/call ${toolName} returned non-JSON content: ${text.slice(0, 120)}`);
  }
}

async function resolveLocalOwner(
  admin: RepoClient,
  requested: string | undefined,
): Promise<{ id: string; label: string }> {
  if (requested) {
    if (requested.includes("@")) {
      const wanted = requested.trim().toLowerCase();
      const users = await listAuthUsers(admin);
      const match = users.find((user) => user.email?.toLowerCase() === wanted);
      if (!match) fail(`no auth user for email: ${wanted}`);
      return { id: match.id, label: match.email ?? wanted };
    }
    return { id: requested, label: requested };
  }
  const users = await listAuthUsers(admin);
  const real = users
    .filter((user) => user.email && !user.email.toLowerCase().endsWith("@milife.test"))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const owner = real[0] ?? users[0];
  if (!owner) {
    fail("no auth user found; pass --owner <uuid>");
  }
  return { id: owner.id, label: owner.email ?? owner.id };
}

async function listAuthUsers(
  admin: RepoClient,
): Promise<{ id: string; email?: string | null; created_at: string }[]> {
  const page = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (page.error) {
    fail(`could not list auth users: ${page.error.message}`);
  }
  return page.data.users.map((user) => ({
    id: user.id,
    email: user.email,
    created_at: user.created_at,
  }));
}

async function runSmoke(
  endpoint: string,
  token: string,
  headers: Record<string, string>,
  persist: boolean,
): Promise<void> {
  const client = await connectHttpClient({ endpoint, token, headers });
  try {
    const listed = await client.listTools();
    const names = listed.tools.map((tool) => tool.name);
    const missing = EXPECTED_TOOLS.filter((name) => !names.includes(name));
    if (missing.length > 0) {
      fail(`tools/list is missing: ${missing.join(", ")}`);
    }
    step(`tools/list: ${names.length} tools (${names.join(", ")})`);

    const todayResult = await client.callTool({ name: "today", arguments: {} });
    const today = parseToolJson<{
      date?: string;
      completedToday?: number;
      streakDays?: number;
      priorities?: unknown[];
      habits?: { done?: number; total?: number };
    }>(todayResult, "today");
    if (typeof today.date !== "string") {
      fail("today returned no date");
    }
    step(
      `today: date=${today.date} priorities=${today.priorities?.length ?? 0} completedToday=${today.completedToday ?? 0} streakDays=${today.streakDays ?? 0} habits=${today.habits?.done ?? 0}/${today.habits?.total ?? 0}`,
    );

    const captureResult = await client.callTool({
      name: "capture",
      arguments: {
        text: "smoke: captura de teste #saude !media /hoje",
        idempotency_key: `mcp-smoke-${randomUUID()}`,
        dry_run: !persist,
      },
    });
    const capture = parseToolJson<{
      ok?: boolean;
      dryRun?: boolean;
      inboxItemId?: string | null;
      error?: { code?: string; message?: string };
    }>(captureResult, "capture");
    if (capture.ok !== true) {
      fail(
        `capture failed: ${capture.error?.code ?? "unknown"} ${capture.error?.message ?? ""}`.trim(),
      );
    }
    step(
      `capture: ok dryRun=${capture.dryRun === true} inboxItemId=${capture.inboxItemId ?? "null"}`,
    );
  } finally {
    await client.close().catch(() => undefined);
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      url: { type: "string" },
      token: { type: "string" },
      owner: { type: "string" },
      write: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }

  const endpoint = values.url?.trim() || process.env.MILIFE_MCP_URL?.trim();
  const token = values.token?.trim() || process.env.MILIFE_MCP_TOKEN?.trim();
  let headers: Record<string, string>;
  try {
    headers = parseMcpHeaders(process.env.MILIFE_MCP_HEADERS);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }

  if (endpoint && token) {
    console.log(`mcp:smoke -> ${endpoint}`);
    await runSmoke(endpoint, token, headers, values.write);
    step("remote endpoint smoke passed");
    console.log("mcp:smoke OK");
    return;
  }

  const secret = process.env.MCP_TOKEN_SECRET?.trim();
  if (!secret) {
    fail(
      "local mode needs MCP_TOKEN_SECRET (or set MILIFE_MCP_URL + MILIFE_MCP_TOKEN to smoke a running endpoint)",
    );
  }

  const config = parseSupabaseEnv();
  const admin = createClient(
    config.NEXT_PUBLIC_SUPABASE_URL,
    config.SUPABASE_SERVICE_ROLE_KEY ?? "",
    {
      db: { schema: config.SUPABASE_DB_SCHEMA },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  ) as unknown as RepoClient;
  const repos = createSupabaseRepos(admin);
  const owner = await resolveLocalOwner(admin, values.owner);

  const handler = createMcpHandler({
    repos: repos.mcp,
    tokenSecret: secret,
    tools: [
      ...createMcpReadTools({ repos, provider: createAiProvider(process.env) }),
      ...createWriteTools({ repos }),
    ],
  });

  const issued = await issueMcpToken(repos.mcp, {
    ownerId: owner.id,
    name: `mcp-smoke-${randomUUID().slice(0, 8)}`,
    scopes: ["read", "write"],
    secret,
  });
  const local = await startLocalMcpEndpoint(handler);
  try {
    console.log(`mcp:smoke -> local in-process endpoint (owner ${owner.label})`);
    await runSmoke(local.endpoint, issued.token, headers, values.write);
    step("token auth + audit trail exercised");
    console.log("mcp:smoke OK");
  } finally {
    await local.close().catch(() => undefined);
    await revokeMcpToken(repos.mcp, issued.id).catch(() => undefined);
  }
}

await main();
