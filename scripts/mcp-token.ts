/**
 * MCP token CLI: `pnpm mcp:token create|revoke ...`
 *
 *   create --name <label> --scopes read[,write] (--owner <uuid> | --email <email>)
 *   revoke (--id <uuid> | --name <label>)
 *
 * Stores only the peppered SHA-256 hash in `mcp_tokens.token_hash` and prints
 * the raw token once, on creation. Uses the service-role key (trusted CLI).
 */

import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { generateMcpToken, parseMcpScopes } from "../src/lib/mcp/token.ts";

const USAGE = `Usage:
  pnpm mcp:token create --name <label> [--scopes read,write] (--owner <uuid> | --email <email>)
  pnpm mcp:token revoke (--id <uuid> | --name <label>)`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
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

async function runCreate(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: {
      name: { type: "string" },
      scopes: { type: "string", default: "read" },
      owner: { type: "string" },
      email: { type: "string" },
    },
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
    scopes = parseMcpScopes(values.scopes);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }

  const client = createAdminClient();
  let ownerId = values.owner;
  if (!ownerId) {
    if (!values.email) {
      fail(`--owner <uuid> or --email <email> is required\n${USAGE}`);
    }
    ownerId = await resolveOwnerByEmail(client, values.email);
  }

  const { token, tokenHash } = generateMcpToken(secret);
  const { data, error } = await client
    .from("mcp_tokens")
    .insert({
      owner_id: ownerId,
      name: values.name.trim(),
      token_hash: tokenHash,
      scopes,
    })
    .select("id, name, scopes, token_hash")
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

async function runRevoke(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: {
      id: { type: "string" },
      name: { type: "string" },
    },
  });
  if (!values.id && !values.name) {
    fail(`--id <uuid> or --name <label> is required\n${USAGE}`);
  }

  const client = createAdminClient();
  const revokedAt = new Date().toISOString();
  let query = client
    .from("mcp_tokens")
    .update({ revoked_at: revokedAt })
    .is("revoked_at", null);
  query = values.id ? query.eq("id", values.id) : query.eq("name", values.name?.trim());
  const { data, error } = await query.select("id, name");
  if (error) {
    fail(`Could not revoke token: ${error.message}`);
  }
  if (!data || data.length === 0) {
    fail(
      values.id
        ? `No active token with id ${values.id}`
        : `No active token named ${values.name}`,
    );
  }
  for (const row of data) {
    console.log(`Revoked token ${row.id} (${row.name})`);
  }
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "create") {
    await runCreate(rest);
    return;
  }
  if (command === "revoke") {
    await runRevoke(rest);
    return;
  }
  fail(USAGE);
}

await main();
