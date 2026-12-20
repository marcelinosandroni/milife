import { z } from "zod";

/**
 * milife has no standalone Supabase project. It lives in the `plataforma`
 * project (sa-east-1) under the `milife` schema — one schema per app.
 * See docs/deploy-target.md and ~/.hermes/shared/supabase-projects-map.md.
 */
export const MILIFE_DB_SCHEMA = "milife";

const SupabaseEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  SUPABASE_DB_SCHEMA: z.string().min(1),
});

export type SupabaseConfig = z.infer<typeof SupabaseEnvSchema>;

/**
 * Pure parser so unit tests can pin the schema contract without a live
 * project or a `server-only` import.
 */
export function parseSupabaseEnv(
  source: Record<string, string | undefined> = process.env,
): SupabaseConfig {
  return SupabaseEnvSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: source.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: source.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: source.SUPABASE_SERVICE_ROLE_KEY?.trim() || undefined,
    SUPABASE_DB_SCHEMA: source.SUPABASE_DB_SCHEMA?.trim() || MILIFE_DB_SCHEMA,
  });
}
