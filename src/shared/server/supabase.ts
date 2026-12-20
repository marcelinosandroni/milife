import "server-only";
import { createClient } from "@supabase/supabase-js";
import { parseSupabaseEnv } from "./supabase-config";

/**
 * Server-side Supabase clients. Every query resolves inside the `milife`
 * schema (`db: { schema: 'milife' }`) unless SUPABASE_DB_SCHEMA overrides it.
 *
 * The anon client relies on RLS; the admin client uses the service role key
 * and bypasses RLS — never expose it to client code.
 */
function clientOptions(schema: string) {
  return {
    db: { schema },
    auth: { persistSession: false, autoRefreshToken: false },
  };
}

export function createSupabaseClient() {
  const config = parseSupabaseEnv();
  return createClient(
    config.NEXT_PUBLIC_SUPABASE_URL,
    config.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    clientOptions(config.SUPABASE_DB_SCHEMA),
  );
}

export function createSupabaseAdminClient() {
  const config = parseSupabaseEnv();
  if (!config.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is required for the Supabase admin client",
    );
  }
  return createClient(
    config.NEXT_PUBLIC_SUPABASE_URL,
    config.SUPABASE_SERVICE_ROLE_KEY,
    clientOptions(config.SUPABASE_DB_SCHEMA),
  );
}
