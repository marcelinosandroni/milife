import { createClient } from "@supabase/supabase-js";

export interface CapturedInboxRow {
  id: string;
  ownerId: string;
  status: string;
  rawText: string;
}

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRole) {
    throw new Error("E2E needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, serviceRole, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: process.env.SUPABASE_DB_SCHEMA ?? "milife" },
  });
}

/** Finds a captured inbox row by its unique raw text so a test can assert persistence and clean up. */
export async function findInboxByText(rawText: string): Promise<CapturedInboxRow | null> {
  const { data, error } = await adminClient()
    .from("inbox_items")
    .select("id, owner_id, status, raw_text")
    .eq("raw_text", rawText)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(`inbox lookup failed: ${error.message}`);
  const row = data?.[0] as
    | { id: string; owner_id: string; status: string; raw_text: string }
    | undefined;
  return row
    ? { id: row.id, ownerId: row.owner_id, status: row.status, rawText: row.raw_text }
    : null;
}

/** Removes the test capture and the XP event its capture action recorded. */
export async function deleteInboxRow(
  row: Pick<CapturedInboxRow, "id" | "ownerId">,
): Promise<void> {
  const admin = adminClient();
  const { error: xpError } = await admin
    .from("xp_events")
    .delete()
    .eq("owner_id", row.ownerId)
    .eq("ref_id", row.id);
  if (xpError) throw new Error(`xp cleanup failed: ${xpError.message}`);
  const { error } = await admin
    .from("inbox_items")
    .delete()
    .eq("id", row.id)
    .eq("owner_id", row.ownerId);
  if (error) throw new Error(`inbox cleanup failed: ${error.message}`);
}
