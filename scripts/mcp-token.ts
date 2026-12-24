/**
 * MCP token CLI: `pnpm mcp:token create|list|revoke|audit ...`
 *
 *   create --name <label> [--scopes read,write] (--owner <uuid> | --email <email>)
 *   list   (--owner <uuid> | --email <email>) [--json]
 *   revoke (--id <uuid> | --name <label>) [--owner <uuid> | --email <email>]
 *   audit  (--owner <uuid> | --email <email>) [--limit <n>] [--json]
 *
 * Stores only the peppered SHA-256 hash in `mcp_tokens.token_hash` and prints
 * the raw token once, on creation. Uses the service-role key (trusted CLI).
 * Token hashes are never selected or printed by list/audit.
 */

import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { generateMcpToken, parseMcpScopes } from "../src/lib/mcp/token.ts";

const USAGE = `Usage:
  pnpm mcp:token create --name <label> [--scopes read,write] (--owner <uuid> | --email <email>)
  pnpm mcp:token list   (--owner <uuid> | --email <email>) [--json]
  pnpm mcp:token revoke (--id <uuid> | --name <label>) [--owner <uuid> | --email <email>]
  pnpm mcp:token audit  (--owner <uuid> | --email <email>) [--limit <n>] [--json]
  pnpm mcp:token --help

Notes:
  - The raw token is shown once on create; only its SHA-256 hash is stored.
  - list/audit never select or print token hashes.
  - owner resolves from --owner <uuid> or --email <email> (auth.users lookup).`;

const AUDIT_DEFAULT_LIMIT = 20;
const AUDIT_MAX_LIMIT = 100;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

type ParseOptions = NonNullable<Parameters<typeof parseArgs>[0]>["options"];

function parseOptions<Opts extends ParseOptions>(
  args: string[],
  options: Opts,
): {
  [K in keyof Opts]: Opts[K] extends { type: "boolean" }
    ? boolean | undefined
    : string | undefined;
} {
  try {
    return parseArgs({ args, options, allowPositionals: false }).values as unknown as {
      [K in keyof Opts]: Opts[K] extends { type: "boolean" }
        ? boolean | undefined
        : string | undefined;
    };
  } catch (error) {
    fail(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
  }
}

function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    fail(
      "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (set them or add .env.local)",
    );
  }
  const schema = process.env.SUPABASE_DB_SCHEMA?.trim() || "milife";
  return createClient(url, serviceKey, {
    db: { schema },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function resolveOwnerByEmail(
  client: ReturnType<typeof createAdminClient>,
  email: string,
): Promise<string> {
  const wanted = email.trim().toLowerCase();
  let page = 1;
  const perPage = 1000;
  for (;;) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage });
    if (error) {
      fail(`Could not list users: ${error.message}`);
    }
    const match = data.users.find((user) => user.email?.toLowerCase() === wanted);
    if (match) {
      return match.id;
    }
    if (data.users.length < perPage) {
      fail(`No auth user found for email: ${wanted}`);
    }
    page += 1;
  }
}

async function resolveOwner(
  client: ReturnType<typeof createAdminClient>,
  owner: string | undefined,
  email: string | undefined,
  required: boolean,
): Promise<string | null> {
  if (owner) return owner;
  if (email) return resolveOwnerByEmail(client, email);
  if (required) {
    fail(`--owner <uuid> or --email <email> is required\n${USAGE}`);
  }
  return null;
}

function formatStamp(value: string | null | undefined): string {
  if (!value) return "never";
  return new Date(value).toISOString().replace("T", " ").slice(0, 19);
}

async function runCreate(args: string[]): Promise<void> {
  const values = parseOptions(args, {
    name: { type: "string" },
    scopes: { type: "string", default: "read" },
    owner: { type: "string" },
    email: { type: "string" },
  });
  if (!values.name) {
    fail(`--name is required\n${USAGE}`);
  }
  const secret = process.env.MCP_TOKEN_SECRET;
  if (!secret) {
    fail("MCP_TOKEN_SECRET is required to hash the token");
  }
  let scopes: ReturnType<typeof parseMcpScopes>;
  try {
    scopes = parseMcpScopes(values.scopes ?? "read");
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }

  const client = createAdminClient();
  const ownerId = await resolveOwner(client, values.owner, values.email, true);

  const { token, tokenHash } = generateMcpToken(secret);
  const { data, error } = await client
    .from("mcp_tokens")
    .insert({
      owner_id: ownerId,
      name: values.name.trim(),
      token_hash: tokenHash,
      scopes,
    })
    .select("id, name, scopes, created_at")
    .single();
  if (error || !data) {
    fail(`Could not create token: ${error?.message ?? "no row returned"}`);
  }

  console.log(`MCP token created (owner ${ownerId})`);
  console.log(`  id:     ${data.id}`);
  console.log(`  name:   ${data.name}`);
  console.log(
    `  scopes: ${Array.isArray(data.scopes) ? data.scopes.join(",") : scopes.join(",")}`,
  );
  console.log(`  token:  ${token}`);
  console.log(
    "Store it now — only the SHA-256 hash was saved and this token is shown once.",
  );
}

async function runList(args: string[]): Promise<void> {
  const values = parseOptions(args, {
    owner: { type: "string" },
    email: { type: "string" },
    json: { type: "boolean", default: false },
  });
  const client = createAdminClient();
  const ownerId = await resolveOwner(client, values.owner, values.email, true);
  const { data, error } = await client
    .from("mcp_tokens")
    .select("id, name, scopes, created_at, last_used_at, revoked_at")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });
  if (error) {
    fail(`Could not list tokens: ${error.message}`);
  }
  const rows = data ?? [];
  if (values.json) {
    console.log(JSON.stringify(rows, null, 2));
    return;
  }
  if (rows.length === 0) {
    console.log(`No MCP tokens for owner ${ownerId}`);
    return;
  }
  console.log(`MCP tokens (owner ${ownerId}):`);
  for (const row of rows) {
    const status = row.revoked_at ? "revoked" : "active";
    const scopes = Array.isArray(row.scopes) ? row.scopes.join(",") : String(row.scopes);
    console.log(`  ${row.id}  ${row.name}  [${scopes}]  ${status}`);
    console.log(
      `    created: ${formatStamp(row.created_at)}  last_used: ${formatStamp(row.last_used_at)}${
        row.revoked_at ? `  revoked: ${formatStamp(row.revoked_at)}` : ""
      }`,
    );
  }
}

async function runRevoke(args: string[]): Promise<void> {
  const values = parseOptions(args, {
    id: { type: "string" },
    name: { type: "string" },
    owner: { type: "string" },
    email: { type: "string" },
  });
  if (!values.id && !values.name) {
    fail(`--id <uuid> or --name <label> is required\n${USAGE}`);
  }

  const client = createAdminClient();
  const ownerId = await resolveOwner(client, values.owner, values.email, false);
  const revokedAt = new Date().toISOString();
  let query = client
    .from("mcp_tokens")
    .update({ revoked_at: revokedAt })
    .is("revoked_at", null);
  query = values.id ? query.eq("id", values.id) : query.eq("name", values.name?.trim());
  if (ownerId) query = query.eq("owner_id", ownerId);
  const { data, error } = await query.select("id, name");
  if (error) {
    fail(`Could not revoke token: ${error.message}`);
  }
  if (!data || data.length === 0) {
    fail(
      values.id
        ? `No active token with id ${values.id}${ownerId ? ` for owner ${ownerId}` : ""}`
        : `No active token named ${values.name}${ownerId ? ` for owner ${ownerId}` : ""}`,
    );
  }
  for (const row of data) {
    console.log(`Revoked token ${row.id} (${row.name})`);
  }
}

async function runAudit(args: string[]): Promise<void> {
  const values = parseOptions(args, {
    owner: { type: "string" },
    email: { type: "string" },
    limit: { type: "string" },
    json: { type: "boolean", default: false },
  });
  const parsedLimit =
    values.limit === undefined ? Number.NaN : Number.parseInt(values.limit, 10);
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(parsedLimit, 1), AUDIT_MAX_LIMIT)
    : AUDIT_DEFAULT_LIMIT;

  const client = createAdminClient();
  const ownerId = await resolveOwner(client, values.owner, values.email, true);
  const { data, error } = await client
    .from("audit_log")
    .select("id, tool, token_id, created_at")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    fail(`Could not load audit log: ${error.message}`);
  }
  const rows = data ?? [];
  if (values.json) {
    console.log(JSON.stringify(rows, null, 2));
    return;
  }
  if (rows.length === 0) {
    console.log(`No audit entries for owner ${ownerId}`);
    return;
  }
  console.log(`Recent MCP audit (owner ${ownerId}, last ${rows.length}):`);
  for (const row of rows) {
    console.log(
      `  ${formatStamp(row.created_at)}  ${row.tool}  token=${row.token_id ?? "—"}  (${row.id})`,
    );
  }
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "--help" || command === "-h" || command === "help") {
    console.log(USAGE);
    return;
  }
  if (command === "create") {
    await runCreate(rest);
    return;
  }
  if (command === "list") {
    await runList(rest);
    return;
  }
  if (command === "revoke") {
    await runRevoke(rest);
    return;
  }
  if (command === "audit") {
    await runAudit(rest);
    return;
  }
  fail(USAGE);
}

await main();
