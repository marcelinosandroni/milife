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
import { E2E_TODAY_EMAIL, ensureE2eUser } from "./session";

const TODAY_LOCK = join(tmpdir(), "milife-e2e-today.lock");
const LOCK_TIMEOUT_MS = 120_000;

const SEED_ID_PREFIX = "00000000-0000-4000-8000-";
const FIXTURE_ID_PREFIX = "eeeeeeee-0000-4000-8000-";

/**
 * Serializes "Hoje" specs across browser projects (chromium + firefox): the
 * fixture is one owner's shared state, and checking a habit mutates it.
 */
export async function withTodayLock<T>(run: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  for (;;) {
    try {
      await mkdir(TODAY_LOCK);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        const info = await stat(TODAY_LOCK);
        if (Date.now() - info.mtimeMs > LOCK_TIMEOUT_MS) {
          await rm(TODAY_LOCK, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - startedAt > LOCK_TIMEOUT_MS) {
        throw new Error("Timed out waiting for the E2E today lock");
      }
      await new Promise((resolve) => setTimeout(resolve, 60 + Math.random() * 80));
    }
  }
  try {
    return await run();
  } finally {
    await rm(TODAY_LOCK, { recursive: true, force: true });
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
 * exactly one priority task concluded on the anchor day. Shifting dates by
 * plain day counts breaks that on every weekday except Sunday (the week
 * boundary moves). Keep one delivery on `today` and fold the other 15 into
 * the current week's elapsed days so 16/19 (84%) holds on any run date.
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

/**
 * Re-anchors the golden seed dataset on the current São Paulo date and moves
 * every id into a dedicated `eeeeeeee-…` namespace, so the "Hoje" E2E owner
 * gets the exact Stitch facts without colliding with the demo seed or the
 * sibling specs' fixtures.
 */
function fixtureDataset(ownerId: string, today: string): SeedDataset {
  const base = buildSeedDataset(ownerId);
  const deltaDays = daysBetween(SEED_TODAY, today);
  const shifted = remapValue(base, deltaDays) as SeedDataset;
  return alignWeekCommitments(shifted, today);
}

async function deleteOwnerRows(
  admin: ReturnType<typeof adminClient>,
  ownerId: string,
  dataset: SeedDataset,
): Promise<void> {
  // Reset by owner AND by the fixture's deterministic ids: a failed run can
  // leave rows from an earlier auth user id still pointing at fixture areas.
  // Habit logs get an extra pass by habit_id: toggling a habit in the UI creates
  // a random-id log owned by the previous run's (deleted) auth user, and the
  // habits delete below would trip `habit_logs_habit_fkey` on it.
  const habitIds = dataset.habits.map((row) => row.id);
  const strayLogs = await admin.from("habit_logs").delete().in("habit_id", habitIds);
  if (strayLogs.error) {
    throw new Error(`habit_logs habit reset failed: ${strayLogs.error.message}`);
  }
  const fixtureIds: readonly (readonly [string, readonly string[]])[] = [
    ["achievements", []],
    ["daily_missions", []],
    ["insights_snapshots", [dataset.snapshot.id]],
    ["milestones", dataset.milestones.map((row) => row.id)],
    ["plans", dataset.plans.map((row) => row.id)],
    ["habit_logs", dataset.habitLogs.map((row) => row.id)],
    ["habits", dataset.habits.map((row) => row.id)],
    ["reviews", [dataset.review.id]],
    ["tasks", dataset.tasks.map((row) => row.id)],
    ["areas", dataset.areas.map((row) => row.id)],
    ["xp_events", dataset.xpEvents.map((row) => row.id)],
  ];
  for (const [table, ids] of fixtureIds) {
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
 * Seeds the full golden dataset (6 areas, 19 week commitments → 84%, 4 habits
 * with 3 done today, 81 habit logs, 109 XP events, 4 plans) for the isolated
 * "Hoje" E2E owner. Idempotent: wipes the owner's rows and re-inserts.
 */
export async function seedTodayFixture(): Promise<{ ownerId: string }> {
  const admin = adminClient();
  const ownerId = await ensureE2eUser(E2E_TODAY_EMAIL);
  const today = saoPauloDate(0);
  const dataset = fixtureDataset(ownerId, today);

  await deleteOwnerRows(admin, ownerId, dataset);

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

  return { ownerId };
}
