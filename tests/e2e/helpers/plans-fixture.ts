import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { buildSeedDataset, SEED_BASE_CREATED_AT } from "../../../src/lib/seed/dataset";
import { E2E_PLANS_EMAIL } from "./session";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRole) {
    throw new Error(
      "E2E plan fixture needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
    );
  }
  return createClient(url, serviceRole, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: process.env.SUPABASE_DB_SCHEMA ?? "milife" },
  });
}

type Admin = ReturnType<typeof adminClient>;

/**
 * Deterministic uuid scoped to the owner: the shared E2E project can hold
 * fixtures from other runs (and orphaned rows from deleted E2E identities),
 * so a fixed literal id would collide on `areas_pkey`. Hashing the owner id
 * with the row key keeps runs idempotent without sharing ids across owners.
 */
function fixtureId(ownerId: string, key: string): string {
  const hex = createHash("sha1").update(`${ownerId}:${key}`).digest("hex");
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

async function findE2eUser(admin: Admin): Promise<string | null> {
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    const match = data.users.find(
      (user) => user.email?.toLowerCase() === E2E_PLANS_EMAIL,
    );
    if (match) return match.id;
    if (data.users.length < 200) break;
  }
  return null;
}

/** Returns the E2E identity id, creating the user if the auth project has none yet. */
export async function ensureE2eOwnerId(): Promise<string> {
  const admin = adminClient();
  const existing = await findE2eUser(admin);
  if (existing) return existing;
  const { error } = await admin.auth.admin.createUser({
    email: E2E_PLANS_EMAIL,
    email_confirm: true,
  });
  if (error && !/already/i.test(error.message)) throw new Error(error.message);
  const created = await findE2eUser(admin);
  if (!created) throw new Error("Could not resolve the E2E user id");
  return created;
}

/**
 * Replaces the E2E owner's plans with the Stitch plans dataset (4 plans,
 * 30 milestones, 75/92/40/60%) using deterministic row ids. Only the owner's
 * plans and milestones are replaced — areas that already exist (same slug) are
 * reused so sibling specs that seed areas are not disturbed.
 */
export async function seedPlansFixture(ownerId: string): Promise<void> {
  const admin = adminClient();
  const dataset = buildSeedDataset(ownerId);

  const { error: milestonesDeleteError } = await admin
    .from("milestones")
    .delete()
    .eq("owner_id", ownerId);
  if (milestonesDeleteError) {
    throw new Error(`milestones cleanup failed: ${milestonesDeleteError.message}`);
  }
  const { error: plansDeleteError } = await admin
    .from("plans")
    .delete()
    .eq("owner_id", ownerId);
  if (plansDeleteError) {
    throw new Error(`plans cleanup failed: ${plansDeleteError.message}`);
  }

  const { data: existingAreas, error: areasReadError } = await admin
    .from("areas")
    .select("id, slug")
    .eq("owner_id", ownerId);
  if (areasReadError) {
    throw new Error(`areas lookup failed: ${areasReadError.message}`);
  }
  const areaIdBySlug = new Map<string, string>(
    ((existingAreas ?? []) as { id: string; slug: string }[]).map((row) => [
      row.slug,
      row.id,
    ]),
  );

  const areaIds = new Map<string, string>();
  const missingAreaRows = dataset.areas.flatMap((area) => {
    const known = areaIdBySlug.get(area.slug);
    if (known) {
      areaIds.set(area.id, known);
      return [];
    }
    const id = fixtureId(ownerId, `area:${area.slug}`);
    areaIds.set(area.id, id);
    return [
      {
        id,
        owner_id: ownerId,
        slug: area.slug,
        name_pt: area.namePt,
        name_en: area.nameEn,
        intention_pt: area.intentionPt,
        intention_en: area.intentionEn,
        pulse: area.pulse,
        sort: area.sort,
        created_at: SEED_BASE_CREATED_AT,
      },
    ];
  });
  if (missingAreaRows.length > 0) {
    const { error } = await admin.from("areas").insert(missingAreaRows);
    if (error) throw new Error(`areas fixture insert failed: ${error.message}`);
  }

  const planIds = new Map<string, string>();
  const planRows = dataset.plans.map((plan, index) => {
    const id = fixtureId(ownerId, `plan:${index}:${plan.title}`);
    planIds.set(plan.id, id);
    return {
      id,
      owner_id: ownerId,
      title: plan.title,
      area_id: areaIds.get(plan.areaId) ?? null,
      horizon: plan.horizon,
      due_on: plan.dueOn,
      status: plan.status,
      created_at: SEED_BASE_CREATED_AT,
    };
  });

  const milestoneRows = dataset.milestones.map((milestone, index) => ({
    id: fixtureId(ownerId, `milestone:${index}:${milestone.title}`),
    plan_id: planIds.get(milestone.planId) ?? null,
    owner_id: ownerId,
    title: milestone.title,
    done: milestone.done,
    done_at: milestone.doneAt ? milestone.doneAt.toISOString() : null,
    sort: milestone.sort,
    created_at: SEED_BASE_CREATED_AT,
  }));

  const { error: plansError } = await admin.from("plans").insert(planRows);
  if (plansError) throw new Error(`plans fixture insert failed: ${plansError.message}`);
  const { error: milestonesError } = await admin.from("milestones").insert(milestoneRows);
  if (milestonesError) {
    throw new Error(`milestones fixture insert failed: ${milestonesError.message}`);
  }
}

/** Reads one milestone's persisted state for the E2E owner. */
export async function findMilestoneState(
  ownerId: string,
  title: string,
): Promise<{ done: boolean; doneAt: string | null } | null> {
  const { data, error } = await adminClient()
    .from("milestones")
    .select("done, done_at")
    .eq("owner_id", ownerId)
    .eq("title", title)
    .maybeSingle();
  if (error) throw new Error(`milestone lookup failed: ${error.message}`);
  const row = data as { done: boolean; done_at: string | null } | null;
  return row ? { done: row.done, doneAt: row.done_at } : null;
}
