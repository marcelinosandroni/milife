import "server-only";
import { createSupabaseRepos } from "@/lib/adapters/supabase";
import type { RepoClient } from "@/lib/adapters/supabase/errors";
import type { Repositories } from "@/lib/domain/ports";

export type { Repositories };
export { createSupabaseRepos };

/** Composition root: repositories backed by the given server Supabase client. */
export function createRepos(client: RepoClient): Repositories {
  return createSupabaseRepos(client);
}
