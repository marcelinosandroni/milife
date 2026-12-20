import { describe, expect, it } from "vitest";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

/**
 * Live contract check against the `plataforma` project: the `milife` schema
 * must be exposed through PostgREST. Skips when the Supabase env is absent
 * (fresh clone without .env.local); CI always has the secrets.
 *
 * PostgREST answers 404 PGRST205 for an exposed schema with no matching table
 * and 406 PGRST106 when the schema is not exposed.
 */
const hasEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);

describe.skipIf(!hasEnv)("Supabase schema milife is exposed", () => {
  it("serves the milife profile without PGRST106", async () => {
    const config = parseSupabaseEnv();
    expect(config.SUPABASE_DB_SCHEMA).toBe("milife");

    const response = await fetch(
      `${config.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/__probe__?select=*`,
      {
        headers: {
          apikey: config.NEXT_PUBLIC_SUPABASE_ANON_KEY,
          Authorization: `Bearer ${config.NEXT_PUBLIC_SUPABASE_ANON_KEY}`,
          "Accept-Profile": config.SUPABASE_DB_SCHEMA,
        },
      },
    );
    const body = (await response.json()) as { code?: string; message?: string };

    expect(body.code, body.message).not.toBe("PGRST106");
    expect(response.status).toBe(404);
    expect(body.code).toBe("PGRST205");
  });
});
