import { createClient } from "@supabase/supabase-js";

export interface InboxSeedSpec {
  rawText: string;
  createdAt: Date;
}

export interface SeedInboxRow {
  id: string;
  rawText: string;
}

/**
 * Seeds pending inbox rows for an isolated E2E owner. Timestamps are explicit
 * so the relative Stitch labels (HÁ 18 MIN / HÁ 2 HORAS / ONTEM / date) are
 * deterministic no matter when the suite runs.
 */
export async function seedInboxItems(
  ownerId: string,
  specs: InboxSeedSpec[],
): Promise<SeedInboxRow[]> {
  const rows = specs.map((spec) => ({
    owner_id: ownerId,
    raw_text: spec.rawText,
    status: "pending",
    created_at: spec.createdAt.toISOString(),
  }));
  const { data, error } = await adminClient()
    .from("inbox_items")
    .insert(rows)
    .select("id, raw_text");
  if (error) throw new Error(`inbox seed failed: ${error.message}`);
  const byText = new Map(
    ((data ?? []) as { id: string; raw_text: string }[]).map((row) => [
      row.raw_text,
      row.id,
    ]),
  );
  return specs.map((spec) => {
    const id = byText.get(spec.rawText);
    if (!id) throw new Error(`inbox seed did not return id for: ${spec.rawText}`);
    return { id, rawText: spec.rawText };
  });
}

/** Removes every row the inbox E2E owner created through capture/triage. */
export async function cleanupOwnerData(ownerId: string): Promise<void> {
  const admin = adminClient();
  for (const table of ["xp_events", "inbox_items", "tasks", "ideas"] as const) {
    const { error } = await admin.from(table).delete().eq("owner_id", ownerId);
    if (error) throw new Error(`${table} cleanup failed: ${error.message}`);
  }
}

/** Task title created by a triage action, or null if no such task exists. */
export async function findTaskTitleById(id: string): Promise<string | null> {
  const { data, error } = await adminClient()
    .from("tasks")
    .select("title")
    .eq("id", id)
    .limit(1);
  if (error) throw new Error(`task lookup failed: ${error.message}`);
  const row = data?.[0] as { title: string } | undefined;
  return row?.title ?? null;
}

/** Idea title created by a triage action, or null if no such idea exists. */
export async function findIdeaTitleById(id: string): Promise<string | null> {
  const { data, error } = await adminClient()
    .from("ideas")
    .select("title")
    .eq("id", id)
    .limit(1);
  if (error) throw new Error(`idea lookup failed: ${error.message}`);
  const row = data?.[0] as { title: string } | undefined;
  return row?.title ?? null;
}

export interface CapturedInboxRow {
  id: string;
  ownerId: string;
  status: string;
  rawText: string;
  triagedKind: string | null;
  triagedId: string | null;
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
    .select("id, owner_id, status, raw_text, triaged_kind, triaged_id")
    .eq("raw_text", rawText)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(`inbox lookup failed: ${error.message}`);
  const row = data?.[0] as
    | {
        id: string;
        owner_id: string;
        status: string;
        raw_text: string;
        triaged_kind: string | null;
        triaged_id: string | null;
      }
    | undefined;
  return row
    ? {
        id: row.id,
        ownerId: row.owner_id,
        status: row.status,
        rawText: row.raw_text,
        triagedKind: row.triaged_kind,
        triagedId: row.triaged_id,
      }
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
