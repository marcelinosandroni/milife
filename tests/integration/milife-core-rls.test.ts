import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

/**
 * Live RLS contract for migration 0001 (`milife` schema).
 *
 * - anon key reads 0 rows from every owner table (RLS answers `[]`).
 * - anon has no access to `allowed_emails` (service_role only).
 * - CHECK constraints reject invalid task status / energy (23514).
 *
 * Skips when Supabase env is absent (fresh clone without .env.local); CI runs
 * it with the project secrets. Locally it can target the local stack.
 */
const hasAnonEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);

const OWNER_TABLES = ["profiles", "areas", "tasks", "inbox_items", "ideas"] as const;

describe.skipIf(!hasAnonEnv)("milife core RLS (0001_core)", () => {
  it("anon reads 0 rows from every owner table", { timeout: 20_000 }, async () => {
    const config = parseSupabaseEnv();
    const results = await Promise.all(
      OWNER_TABLES.map(async (table) => {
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
  });

  it("anon cannot read allowed_emails", async () => {
    const config = parseSupabaseEnv();
    const response = await fetch(
      `${config.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/allowed_emails?select=email`,
      {
        headers: {
          apikey: config.NEXT_PUBLIC_SUPABASE_ANON_KEY,
          Authorization: `Bearer ${config.NEXT_PUBLIC_SUPABASE_ANON_KEY}`,
          "Accept-Profile": config.SUPABASE_DB_SCHEMA,
        },
      },
    );
    expect([401, 403]).toContain(response.status);
  });

  it("CHECK constraints reject invalid status and energy", async ({ skip }) => {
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
    const owner_id = randomUUID();

    const badStatus = await admin
      .from("tasks")
      .insert({ owner_id, title: "invalid status", status: "invalido" });
    expect(badStatus.error?.code, JSON.stringify(badStatus.error)).toBe("23514");

    const badEnergy = await admin
      .from("tasks")
      .insert({ owner_id, title: "invalid energy", energy: "extrema" });
    expect(badEnergy.error?.code, JSON.stringify(badEnergy.error)).toBe("23514");
  });
});
