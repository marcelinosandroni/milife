import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

/**
 * Live RLS contract for migration 0002 (`milife` schema).
 *
 * - anon key reads 0 rows from all 14 content/telemetry/AI/gamification/MCP tables.
 * - CHECK constraints reject invalid xp_events kind/points, mcp_tokens hash and
 *   audit_log tool via the admin client (23514).
 *
 * Skips when Supabase env is absent (fresh clone without .env.local); CI runs
 * it with the project secrets. Locally it can target the local stack.
 */
const hasAnonEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);

const CONTENT_TABLES = [
  "plans",
  "milestones",
  "skills",
  "experiences",
  "habits",
  "habit_logs",
  "reviews",
  "xp_events",
  "achievements",
  "daily_missions",
  "ai_messages",
  "insights_snapshots",
  "mcp_tokens",
  "audit_log",
] as const;

describe.skipIf(!hasAnonEnv)("milife content RLS (0002_content)", () => {
  it(
    "anon reads 0 rows from all 14 tables",
    { timeout: 20_000 },
    async () => {
      const config = parseSupabaseEnv();
      const results = await Promise.all(
        CONTENT_TABLES.map(async (table) => {
          const response = await fetch(
            `${config.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${table}?select=id`,
            {
              headers: {
                apikey: config.NEXT_PUBLIC_SUPABASE_ANON_KEY,
                Authorization: `Bearer ${config.NEXT_PUBLIC_SUPABASE_ANON_KEY}`,
                "Accept-Profile": config.SUPABASE_DB_SCHEMA,
              },
            },
          );
          return { table, response, body: await response.json() };
        }),
      );
      for (const { table, response, body } of results) {
        expect(response.status, `${table}: ${JSON.stringify(body)}`).toBe(200);
        expect(body, `${table} must expose 0 rows to anon`).toEqual([]);
      }
    },
  );

  it("CHECK constraints reject invalid xp_events, mcp_tokens and audit_log rows", async ({
    skip,
  }) => {
    const config = parseSupabaseEnv();
    if (!config.SUPABASE_SERVICE_ROLE_KEY) {
      skip("SUPABASE_SERVICE_ROLE_KEY not set");
    }
    const admin = createClient(
      config.NEXT_PUBLIC_SUPABASE_URL,
      config.SUPABASE_SERVICE_ROLE_KEY ?? "",
      {
        db: { schema: config.SUPABASE_DB_SCHEMA },
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
    const ownerId = randomUUID();

    const badKind = await admin
      .from("xp_events")
      .insert({ owner_id: ownerId, kind: "nap", points: 5 });
    expect(badKind.error?.code, JSON.stringify(badKind.error)).toBe("23514");

    const zeroPoints = await admin
      .from("xp_events")
      .insert({ owner_id: ownerId, kind: "capture", points: 0 });
    expect(zeroPoints.error?.code, JSON.stringify(zeroPoints.error)).toBe("23514");

    const badHash = await admin
      .from("mcp_tokens")
      .insert({ owner_id: ownerId, name: "probe", token_hash: "not-a-hash" });
    expect(badHash.error?.code, JSON.stringify(badHash.error)).toBe("23514");

    const blankTool = await admin
      .from("audit_log")
      .insert({ owner_id: ownerId, tool: "  " });
    expect(blankTool.error?.code, JSON.stringify(blankTool.error)).toBe("23514");
  });
});
