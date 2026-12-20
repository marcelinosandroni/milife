import { createClient } from "@supabase/supabase-js";
import { E2E_EMAIL } from "./session";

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

export interface ReviewRow {
  id: string;
  ownerId: string;
  weekStart: string;
  status: string;
  advances: string[];
  blockers: string;
  drops: string;
  nextWeek: string;
  aiAudit: string | null;
  completedAt: string | null;
}

export interface ReviewXpRow {
  kind: string;
  points: number;
}

async function e2eOwnerIds(): Promise<string[]> {
  const admin = adminClient();
  const ids: string[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`auth lookup failed: ${error.message}`);
    ids.push(
      ...data.users
        .filter((user) => user.email?.toLowerCase() === E2E_EMAIL)
        .map((user) => user.id),
    );
    if (data.users.length < 200) break;
  }
  return ids;
}

/** Clears the E2E owner's review (and its XP/achievement) for one ISO week. */
export async function resetReviewWeek(weekStart: string): Promise<void> {
  const admin = adminClient();
  const owners = await e2eOwnerIds();
  if (owners.length === 0) return;

  const { data: rows, error: selectError } = await admin
    .from("reviews")
    .select("id, owner_id")
    .eq("week_start", weekStart)
    .in("owner_id", owners);
  if (selectError) throw new Error(`review lookup failed: ${selectError.message}`);

  for (const row of (rows ?? []) as { id: string; owner_id: string }[]) {
    const { error: xpError } = await admin
      .from("xp_events")
      .delete()
      .eq("owner_id", row.owner_id)
      .eq("ref_id", row.id);
    if (xpError) throw new Error(`review xp cleanup failed: ${xpError.message}`);
  }

  const { error: achievementError } = await admin
    .from("achievements")
    .delete()
    .in("owner_id", owners)
    .eq("code", "week_reviewed");
  if (achievementError) {
    throw new Error(`review achievement cleanup failed: ${achievementError.message}`);
  }

  const { error: deleteError } = await admin
    .from("reviews")
    .delete()
    .in("owner_id", owners)
    .eq("week_start", weekStart);
  if (deleteError) throw new Error(`review cleanup failed: ${deleteError.message}`);
}

/** Reads the E2E owner's review for the week, or null when none was saved. */
export async function findReviewForWeek(weekStart: string): Promise<ReviewRow | null> {
  const owners = await e2eOwnerIds();
  if (owners.length === 0) return null;
  const { data, error } = await adminClient()
    .from("reviews")
    .select(
      "id, owner_id, week_start, status, advances, blockers, drops, next_week, ai_audit, completed_at",
    )
    .eq("week_start", weekStart)
    .in("owner_id", owners)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(`review lookup failed: ${error.message}`);
  const row = data?.[0] as
    | {
        id: string;
        owner_id: string;
        week_start: string;
        status: string;
        advances: string[] | null;
        blockers: string | null;
        drops: string | null;
        next_week: string | null;
        ai_audit: string | null;
        completed_at: string | null;
      }
    | undefined;
  return row
    ? {
        id: row.id,
        ownerId: row.owner_id,
        weekStart: row.week_start,
        status: row.status,
        advances: row.advances ?? [],
        blockers: row.blockers ?? "",
        drops: row.drops ?? "",
        nextWeek: row.next_week ?? "",
        aiAudit: row.ai_audit,
        completedAt: row.completed_at,
      }
    : null;
}

/** XP events tied to a review row (the `review_done` event carries the 50 XP). */
export async function findReviewXpEvents(reviewId: string): Promise<ReviewXpRow[]> {
  const { data, error } = await adminClient()
    .from("xp_events")
    .select("kind, points")
    .eq("ref_id", reviewId);
  if (error) throw new Error(`review xp lookup failed: ${error.message}`);
  return ((data ?? []) as { kind: string; points: number }[]).map((row) => ({
    kind: row.kind,
    points: row.points,
  }));
}
