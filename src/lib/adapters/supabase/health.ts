import type { RepoClient } from "./errors";

export type DatabaseHealth = "ok" | "error";

/**
 * Cheapest reachable proof that Supabase answers: a one-row read on `areas`
 * through the anon client (RLS returns zero rows without an error when the
 * schema and table exist). Any transport or PostgREST error means unhealthy.
 */
export async function probeSupabase(client: RepoClient): Promise<DatabaseHealth> {
  try {
    const { error } = await client.from("areas").select("id").limit(1);
    return error ? "error" : "ok";
  } catch {
    return "error";
  }
}
