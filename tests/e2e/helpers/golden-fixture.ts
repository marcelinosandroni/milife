import { mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  addDays,
  diffCalendarDays,
  startOfWeek,
  toCalendarDate,
} from "../../../src/lib/domain/kernel";
import {
  buildSeedDataset,
  SEED_TODAY,
  type SeedDataset,
} from "../../../src/lib/seed/dataset";
import { computeSeedInsights } from "../../../src/lib/seed/golden";
import { E2E_GOLDEN_EMAIL, ensureE2eUser } from "./session";

const GOLDEN_LOCK = join(tmpdir(), "milife-e2e-golden.lock");
const LOCK_TIMEOUT_MS = 180_000;

const SEED_ID_PREFIX = "00000000-0000-4000-8000-";
const FIXTURE_ID_PREFIX = "dddddddd-0000-4000-8000-";

/**
 * Serializes the golden-flow specs across browser projects (chromium + firefox):
 * both projects share one owner whose rows the UI mutates end to end.
 */
export async function withGoldenLock<T>(run: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  for (;;) {
    try {
      await mkdir(GOLDEN_LOCK);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        const info = await stat(GOLDEN_LOCK);
        if (Date.now() - info.mtimeMs > LOCK_TIMEOUT_MS) {
          await rm(GOLDEN_LOCK, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - startedAt > LOCK_TIMEOUT_MS) {
        throw new Error("Timed out waiting for the E2E golden lock");
      }
      await new Promise((resolve) => setTimeout(resolve, 60 + Math.random() * 80));
    }
  }
  try {
    return await run();
  } finally {
    await rm(GOLDEN_LOCK, { recursive: true, force: true });
  }
}

export function goldenAdminClient() {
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

type Admin = ReturnType<typeof goldenAdminClient>;

/** São Paulo calendar date as YYYY-MM-DD shifted by `offsetDays`. */
function saoPauloDate(offsetDays: number): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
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
 * The seed week is Mon–Sun with 16 critical deliveries spread across it and
 * exactly one priority task concluded on the anchor day. A plain day shift
 * breaks 16/19 (84%) on every weekday except Sunday because the week boundary
 * moves. Keep one delivery on `today` and fold the other 15 into the current
 * week's elapsed days so consistency holds on any run date.
 */
function alignWeekCommitments(dataset: SeedDataset, today: string): SeedDataset {
  const weekStart = startOfWeek(today);
  const elapsedDays: string[] = [];
  for (let day = weekStart; day < today; day = addDays(day, 1)) {
    elapsedDays.push(day);
  }
  if (elapsedDays.length === 0) elapsedDays.push(today);
  let slot = 0;
  const tasks = dataset.tasks.map((task) => {
    if (
      task.status !== "concluida" ||
      task.priority === null ||
      task.completedAt === null
    ) {
      return task;
    }
    const doneOn = toCalendarDate(task.completedAt);
    if (doneOn === today) return task;
    const targetDay = elapsedDays[slot % elapsedDays.length] ?? today;
    slot += 1;
    const shiftMs = diffCalendarDays(doneOn, targetDay) * 86_400_000;
    return { ...task, completedAt: new Date(task.completedAt.getTime() + shiftMs) };
  });
  return { ...dataset, tasks };
}

/** Seed dates of the reference week whose focus minutes sum to 860 (14h20m). */
const SEED_FOCUS_WEEK = [
  "2026-12-14",
  "2026-12-15",
  "2026-12-16",
  "2026-12-17",
  "2026-12-18",
  "2026-12-19",
  "2026-12-20",
] as const;

/**
 * The insights screen sums focus minutes from Monday through `today`; a plain
 * day shift pushes the reference week's 860 minutes across the week boundary.
 * Re-anchor those seven entries into the current week's elapsed days, keeping
 * every minute, so "14h20m" holds on any run date.
 */
function alignWeekFocus(
  dataset: SeedDataset,
  deltaDays: number,
  today: string,
): SeedDataset {
  const weekStart = startOfWeek(today);
  const elapsedDays: string[] = [];
  for (let day = weekStart; day <= today; day = addDays(day, 1)) {
    elapsedDays.push(day);
  }
  const shiftedSeedWeek = new Set(
    SEED_FOCUS_WEEK.map((day) => addDaysIso(day, deltaDays)),
  );
  const weekEntries = dataset.focusEntries.filter((entry) =>
    shiftedSeedWeek.has(entry.onDate),
  );
  if (weekEntries.length === 0) return dataset;
  const rest = dataset.focusEntries.filter((entry) => !shiftedSeedWeek.has(entry.onDate));
  const realigned = weekEntries.map((entry, index) => ({
    ...entry,
    onDate: elapsedDays[index % elapsedDays.length] ?? today,
  }));
  return { ...dataset, focusEntries: [...rest, ...realigned] };
}

/**
 * Re-anchors the golden dataset on today and moves every id into its own
 * `dddddddd-…` namespace so the golden-flow owner gets the Stitch facts
 * (14 tasks · 7 inbox · 9 ideas · 84% · 3/4 habits) without colliding with the
 * demo seed or sibling specs' fixtures.
 */
export function goldenDataset(
  ownerId: string,
  today: string = saoPauloDate(0),
): SeedDataset {
  const base = buildSeedDataset(ownerId);
  const deltaDays = daysBetween(SEED_TODAY, today);
  const shifted = remapValue(base, deltaDays) as SeedDataset;
  return alignWeekFocus(alignWeekCommitments(shifted, today), deltaDays, today);
}

async function deleteOwnerRows(
  admin: Admin,
  ownerId: string,
  dataset: SeedDataset,
): Promise<void> {
  // Reset by owner AND by the fixture's deterministic ids: a failed run can
  // leave rows from an earlier auth user id still pointing at fixture areas.
  const tables: readonly (readonly [string, readonly string[]])[] = [
    ["achievements", []],
    ["daily_missions", []],
    ["ai_messages", []],
    ["xp_events", dataset.xpEvents.map((row) => row.id)],
    ["insights_snapshots", [dataset.snapshot.id]],
    ["milestones", dataset.milestones.map((row) => row.id)],
    ["plans", dataset.plans.map((row) => row.id)],
    ["habit_logs", dataset.habitLogs.map((row) => row.id)],
    ["habits", dataset.habits.map((row) => row.id)],
    ["reviews", [dataset.review.id]],
    ["inbox_items", dataset.inboxItems.map((row) => row.id)],
    ["ideas", dataset.ideas.map((row) => row.id)],
    ["tasks", dataset.tasks.map((row) => row.id)],
    ["areas", dataset.areas.map((row) => row.id)],
  ];
  for (const [table, ids] of tables) {
    const byOwner = await admin.from(table).delete().eq("owner_id", ownerId);
    if (byOwner.error) throw new Error(`${table} reset failed: ${byOwner.error.message}`);
    if (ids.length > 0) {
      const byId = await admin
        .from(table)
        .delete()
        .in("id", [...ids]);
      if (byId.error) throw new Error(`${table} id reset failed: ${byId.error.message}`);
    }
  }
}

async function insertRows(
  admin: Admin,
  table: string,
  rows: readonly Record<string, unknown>[],
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await admin.from(table).upsert(rows as Record<string, unknown>[], {
    onConflict: "id",
  });
  if (error) throw new Error(`${table} seed failed: ${error.message}`);
}

async function seedDataset(
  admin: Admin,
  ownerId: string,
  dataset: SeedDataset,
): Promise<void> {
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

  // Focus telemetry is read from insights_snapshots; the golden helper derives
  // the exact Stitch numbers (860 min → 14h20m) from the seeded facts.
  await insertRows(admin, "insights_snapshots", [
    {
      id: dataset.snapshot.id,
      owner_id: ownerId,
      computed_on: dataset.snapshot.computedOn,
      window_days: dataset.snapshot.windowDays,
      metrics: computeSeedInsights(dataset),
      created_at: dataset.snapshot.createdAt.toISOString(),
    },
  ]);
}

export interface GoldenFixture {
  ownerId: string;
  dataset: SeedDataset;
  admin: Admin;
}

/**
 * Resets and seeds the golden owner, runs `run`, then wipes the owner's rows
 * again so the shared Supabase project stays clean for the next spec.
 */
export async function withGoldenFixture<T>(
  run: (fixture: GoldenFixture) => Promise<T>,
): Promise<T> {
  return withGoldenLock(async () => {
    const admin = goldenAdminClient();
    const ownerId = await ensureE2eUser(E2E_GOLDEN_EMAIL);
    const dataset = goldenDataset(ownerId);
    await deleteOwnerRows(admin, ownerId, dataset);
    await seedDataset(admin, ownerId, dataset);
    try {
      return await run({ ownerId, dataset, admin });
    } finally {
      await deleteOwnerRows(admin, ownerId, dataset);
    }
  });
}
