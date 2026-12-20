import "server-only";
import { createClient } from "@supabase/supabase-js";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

export {
  createSupabaseAdminClient,
  createSupabaseClient,
} from "@/shared/server/supabase";

/**
 * Server-side Supabase client acting as the signed-in user: the access token
 * travels in the Authorization header so PostgREST applies RLS (`auth.uid()`).
 */
export function createSupabaseUserClient(accessToken: string) {
  const env = parseSupabaseEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    db: { schema: env.SUPABASE_DB_SCHEMA },
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}
