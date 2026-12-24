import { mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  buildSeedDataset,
  SEED_TODAY,
  type SeedDataset,
} from "../../../src/lib/seed/dataset";
import { computeSeedInsights } from "../../../src/lib/seed/golden";
import { runScopedId } from "./run-ids";
import { ensureE2eUser, VISUAL_QA_EMAIL } from "./session";

const VISUAL_QA_LOCK = join(tmpdir(), "milife-e2e-visual-qa.lock");
const LOCK_TIMEOUT_MS = 180_000;

const SEED_ID_PREFIX = "00000000-0000-4000-8000-";
// Per-run prefix: keep the seed's 12-char suffix, swap the leading namespace
// so concurrent CI runs never upsert each other's rows on primary key.
const FIXTURE_ID_PREFIX = runScopedId("visualqa:fixture").slice(0, 24);

/** Serializes visual-QA runs: the fixture wipes and re-seeds one owner's state. */
export async function withVisualQaLock<T>(run: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  for (;;) {
    try {
      await mkdir(VISUAL_QA_LOCK);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        const info = await stat(VISUAL_QA_LOCK);
        if (Date.now() - info.mtimeMs > 600_000) {
          await rm(VISUAL_QA_LOCK, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - startedAt > LOCK_TIMEOUT_MS) {
        throw new Error("Timed out waiting for the E2E visual-qa lock");
      }
      await new Promise((resolve) => setTimeout(resolve, 60 + Math.random() * 80));
    }
  }
  try {
    return await run();
  } finally {
    await rm(VISUAL_QA_LOCK, { recursive: true, force: true });
  }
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

/** São Paulo calendar date as YYYY-MM-DD. */
function saoPauloDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function utcMillis(date: string): number {
  return Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
  );
}

function daysBetween(from: string, to: string): number {
  return Math.round((utcMillis(to) - utcMillis(from)) / 86_400_000);
}

function addDaysIso(date: string, days: number): string {
  return new Date(utcMillis(date) + days * 86_400_000).toISOString().slice(0, 10);
}

function remapValue(value: unknown, deltaDays: number): unknown {
  if (value instanceof Date) {
    return new Date(value.getTime() + deltaDays * 86_400_000);
  }
  if (typeof value === "string") {
    if (value.startsWith(SEED_ID_PREFIX)) {
      return FIXTURE_ID_PREFIX + value.slice(SEED_ID_PREFIX.length);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return addDaysIso(value, deltaDays);
    }
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => remapValue(item, deltaDays));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      out[key] = remapValue(inner, deltaDays);
    }
    return out;
  }
  return value;
}

/**
 * Re-anchors the golden seed dataset on today's São Paulo date and moves every
 * id into a dedicated `ffffffff-…` namespace so the visual-QA owner gets the
 * exact Stitch facts without colliding with the demo seed or sibling fixtures.
 */
export function visualQaDataset(
  ownerId: string,
  today: string = saoPauloDate(),
): SeedDataset {
  const base = buildSeedDataset(ownerId);
  const deltaDays = daysBetween(SEED_TODAY, today);
  return remapValue(base, deltaDays) as SeedDataset;
}

/** Rows keyed by each table's fixture ids, so wipes survive owner churn. */
function cleanupIds(dataset: SeedDataset): Record<string, string[]> {
  return {
    achievements: [],
    ai_messages: [],
    daily_missions: [],
    insights_snapshots: [dataset.snapshot.id],
    milestones: dataset.milestones.map((row) => row.id),
    plans: dataset.plans.map((row) => row.id),
    habit_logs: dataset.habitLogs.map((row) => row.id),
    habits: dataset.habits.map((row) => row.id),
    reviews: [dataset.review.id],
    tasks: dataset.tasks.map((row) => row.id),
    ideas: dataset.ideas.map((row) => row.id),
    inbox_items: dataset.inboxItems.map((row) => row.id),
    skills: dataset.skills.map((row) => row.id),
    experiences: dataset.experiences.map((row) => row.id),
    areas: dataset.areas.map((row) => row.id),
    xp_events: dataset.xpEvents.map((row) => row.id),
  };
}

async function deleteOwnerRows(
  admin: ReturnType<typeof adminClient>,
  ownerId: string,
  dataset: SeedDataset,
): Promise<void> {
  for (const [table, tableIds] of Object.entries(cleanupIds(dataset))) {
    const { error: byOwner } = await admin.from(table).delete().eq("owner_id", ownerId);
    if (byOwner) throw new Error(`${table} reset failed: ${byOwner.message}`);
    if (tableIds.length === 0) continue;
    const { error: byId } = await admin.from(table).delete().in("id", tableIds);
    if (byId) throw new Error(`${table} orphan reset failed: ${byId.message}`);
  }
}

async function insertRows(
  admin: ReturnType<typeof adminClient>,
  table: string,
  rows: readonly Record<string, unknown>[],
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await admin.from(table).upsert(rows as Record<string, unknown>[], {
    onConflict: "id",
  });
  if (error) throw new Error(`${table} seed failed: ${error.message}`);
}

/**
 * Seeds the full golden dataset (profile, 6 areas, 14 tasks, 7 inbox items,
 * 9 ideas, 12 skills, 3 experiences, 4 plans + milestones, 4 habits, 81 habit
 * logs, review, 109 XP events, insights snapshot) for the isolated visual-QA
 * owner. Idempotent: wipes the owner's rows and re-inserts.
 */
export async function seedVisualQaFixture(): Promise<{ ownerId: string; today: string }> {
  const admin = adminClient();
  const ownerId = await ensureE2eUser(VISUAL_QA_EMAIL);
  const today = saoPauloDate();
  const dataset = visualQaDataset(ownerId, today);

  await deleteOwnerRows(admin, ownerId, dataset);

  const profile = dataset.profile;
  await insertRows(admin, "profiles", [
    {
      id: profile.id,
      display_name: profile.displayName,
      locale: profile.locale,
      timezone: profile.timezone,
      streak_current: profile.streakCurrent,
      streak_longest: profile.streakLongest,
      last_active_on: profile.lastActiveOn,
      created_at: profile.createdAt.toISOString(),
    },
  ]);

  await insertRows(
    admin,
    "areas",
    dataset.areas.map((area) => ({
      id: area.id,
      owner_id: ownerId,
      slug: area.slug,
      name_pt: area.namePt,
      name_en: area.nameEn,
      intention_pt: area.intentionPt,
      intention_en: area.intentionEn,
      pulse: area.pulse,
      sort: area.sort,
    })),
  );

  await insertRows(
    admin,
    "tasks",
    dataset.tasks.map((task) => ({
      id: task.id,
      owner_id: ownerId,
      title: task.title,
      notes: task.notes,
      area_id: task.areaId,
      energy: task.energy,
      status: task.status,
      priority: task.priority,
      due_on: task.dueOn,
      postponed_count: task.postponedCount,
      completed_at: task.completedAt ? task.completedAt.toISOString() : null,
      created_at: task.createdAt.toISOString(),
      updated_at: task.updatedAt.toISOString(),
    })),
  );

  await insertRows(
    admin,
    "inbox_items",
    dataset.inboxItems.map((item) => ({
      id: item.id,
      owner_id: ownerId,
      raw_text: item.rawText,
      area_id: item.areaId,
      status: item.status,
      created_at: item.createdAt.toISOString(),
    })),
  );

  await insertRows(
    admin,
    "ideas",
    dataset.ideas.map((idea) => ({
      id: idea.id,
      owner_id: ownerId,
      title: idea.title,
      body: idea.body,
      area_id: idea.areaId,
      kind: idea.kind,
      status: idea.status,
      created_at: idea.createdAt.toISOString(),
    })),
  );

  await insertRows(
    admin,
    "skills",
    dataset.skills.map((skill) => ({
      id: skill.id,
      owner_id: ownerId,
      name: skill.name,
      level: skill.level,
      description: skill.description,
      evidence: skill.evidence,
      sort: skill.sort,
    })),
  );

  await insertRows(
    admin,
    "experiences",
    dataset.experiences.map((experience) => ({
      id: experience.id,
      owner_id: ownerId,
      role: experience.role,
      company: experience.company,
      start_year: experience.startYear,
      end_year: experience.endYear,
      impact: experience.impact,
      sort: experience.sort,
    })),
  );

  await insertRows(
    admin,
    "plans",
    dataset.plans.map((plan) => ({
      id: plan.id,
      owner_id: ownerId,
      title: plan.title,
      area_id: plan.areaId,
      horizon: plan.horizon,
      due_on: plan.dueOn,
      status: plan.status,
    })),
  );

  await insertRows(
    admin,
    "milestones",
    dataset.milestones.map((milestone) => ({
      id: milestone.id,
      plan_id: milestone.planId,
      owner_id: ownerId,
      title: milestone.title,
      done: milestone.done,
      done_at: milestone.doneAt ? milestone.doneAt.toISOString() : null,
      sort: milestone.sort,
    })),
  );

  await insertRows(
    admin,
    "habits",
    dataset.habits.map((habit) => ({
      id: habit.id,
      owner_id: ownerId,
      name: habit.name,
      area_id: habit.areaId,
      cadence: habit.cadence,
      target_per_week: habit.targetPerWeek,
      active: habit.active,
      sort: habit.sort,
    })),
  );

  await insertRows(
    admin,
    "habit_logs",
    dataset.habitLogs.map((log) => ({
      id: log.id,
      owner_id: ownerId,
      habit_id: log.habitId,
      on_date: log.onDate,
      done: log.done,
      created_at: log.createdAt.toISOString(),
    })),
  );

  const review = dataset.review;
  await insertRows(admin, "reviews", [
    {
      id: review.id,
      owner_id: ownerId,
      week_start: review.weekStart,
      advances: review.advances,
      blockers: review.blockers,
      drops: review.drops,
      next_week: review.nextWeek,
      ai_audit: review.aiAudit,
      status: review.status,
      completed_at: review.completedAt ? review.completedAt.toISOString() : null,
      created_at: new Date().toISOString(),
    },
  ]);

  await insertRows(
    admin,
    "xp_events",
    dataset.xpEvents.map((event) => ({
      id: event.id,
      owner_id: ownerId,
      kind: event.kind,
      points: event.points,
      ref_id: event.refId,
      on_date: event.onDate,
      created_at: event.createdAt.toISOString(),
    })),
  );

  const snapshot = dataset.snapshot;
  await insertRows(admin, "insights_snapshots", [
    {
      id: snapshot.id,
      owner_id: ownerId,
      computed_on: snapshot.computedOn,
      window_days: snapshot.windowDays,
      metrics: computeSeedInsights(dataset),
      created_at: snapshot.createdAt.toISOString(),
    },
  ]);

  return { ownerId, today };
}
