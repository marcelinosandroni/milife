import "server-only";
import { type DatabaseHealth, probeSupabase } from "@/lib/adapters/supabase/health";
import { createSupabaseClient } from "./supabase";

export type { DatabaseHealth };

export async function checkDatabase(): Promise<DatabaseHealth> {
  try {
    return await probeSupabase(createSupabaseClient());
  } catch {
    return "error";
  }
}
