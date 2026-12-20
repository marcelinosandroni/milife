import { describe, expect, it } from "vitest";
import { MILIFE_DB_SCHEMA, parseSupabaseEnv } from "@/shared/server/supabase-config";

const base = {
  NEXT_PUBLIC_SUPABASE_URL: "https://sxepnbsjhcpapbjkfgao.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-placeholder",
};

describe("parseSupabaseEnv", () => {
  it("defaults the db schema to milife", () => {
    const config = parseSupabaseEnv(base);
    expect(MILIFE_DB_SCHEMA).toBe("milife");
    expect(config.SUPABASE_DB_SCHEMA).toBe("milife");
    expect(config.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
  });

  it("treats an empty SUPABASE_DB_SCHEMA as milife", () => {
    expect(
      parseSupabaseEnv({ ...base, SUPABASE_DB_SCHEMA: "  " }).SUPABASE_DB_SCHEMA,
    ).toBe("milife");
  });

  it("honours an explicit schema override", () => {
    expect(
      parseSupabaseEnv({ ...base, SUPABASE_DB_SCHEMA: "milife_test" }).SUPABASE_DB_SCHEMA,
    ).toBe("milife_test");
  });

  it("keeps the service role key when present", () => {
    const config = parseSupabaseEnv({
      ...base,
      SUPABASE_SERVICE_ROLE_KEY: "service-placeholder",
    });
    expect(config.SUPABASE_SERVICE_ROLE_KEY).toBe("service-placeholder");
  });

  it("rejects a missing or invalid URL", () => {
    expect(() =>
      parseSupabaseEnv({ ...base, NEXT_PUBLIC_SUPABASE_URL: undefined }),
    ).toThrow();
    expect(() =>
      parseSupabaseEnv({ ...base, NEXT_PUBLIC_SUPABASE_URL: "not-a-url" }),
    ).toThrow();
  });

  it("rejects a missing anon key", () => {
    expect(() =>
      parseSupabaseEnv({ ...base, NEXT_PUBLIC_SUPABASE_ANON_KEY: "" }),
    ).toThrow();
  });
});
