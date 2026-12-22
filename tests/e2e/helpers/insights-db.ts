import { createClient } from "@supabase/supabase-js";

import { E2E_INSIGHTS_EMAIL, ensureE2eUser } from "./session";

/**
 * Seeds a deterministic, owner-scoped fixture whose properties reproduce the
 * Stitch golden numbers through the real domain:
 *
 * - 50 completed tasks in the 30-day window with 210 postponements → 4,2x
 * - focus snapshot of 860 minutes this week → 14h20m
 * - 9 ideas, 2 converted (promoted + tasked) → 22%
 * - areas [20, 14, 8, 4, 3, 1] → top two 34/50 → 68/32
 * - 16 of 19 critical commitments delivered without postponement → 84%
 * - 3 of 4 habits checked today → 3/4
 *
 * Rows use ids derived from the owner id and upsert on primary key, so parallel
 * Playwright projects (chromium + firefox) can seed the same identity at the
 * same time without deleting each other's rows.
 */

type FixtureGroup = "a" | "b" | "c" | "d" | "e" | "f";

const AREA_WEIGHTS = [20, 14, 8, 4, 3, 1];
const AREAS = [
  { slug: "carreira", namePt: "Carreira", nameEn: "Career" },
  { slug: "financas", namePt: "Finanças", nameEn: "Finance" },
  { slug: "estudos", namePt: "Estudos", nameEn: "Studies" },
  { slug: "saude", namePt: "Saúde", nameEn: "Health" },
  { slug: "relacoes", namePt: "Relações", nameEn: "Relationships" },
  { slug: "casa", namePt: "Casa", nameEn: "Home" },
] as const;

const IDEA_STATUSES = [
  "promoted",
  "tasked",
  "incubating",
  "incubating",
  "incubating",
  "incubating",
  "incubating",
  "incubating",
  "archived",
] as const;

export const FOCUS_SNAPSHOT_MINUTES = 860;

/** `en-CA` formats a calendar day as YYYY-MM-DD in the given timezone. */
export function saoPauloDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addCalendarDays(day: string, delta: number): string {
  const date = new Date(`${day}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

export function isoWeekStart(day: string): string {
  const date = new Date(`${day}T12:00:00.000Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  return addCalendarDays(day, -offset);
}

function dayDiff(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T12:00:00.000Z`) - Date.parse(`${from}T12:00:00.000Z`)) /
      86_400_000,
  );
}

function fixtureId(ownerId: string, group: FixtureGroup, index: number): string {
  const prefix = ownerId.slice(0, 8);
  const middle = `${group}000`;
  return `${prefix}-${middle}-4000-8000-${String(index).padStart(12, "0")}`;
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

export interface InsightsFixture {
  ownerId: string;
  today: string;
  weekStart: string;
}

interface CompletedSpec {
  areaIndex: number;
  priority: string | null;
  postponedCount: number;
  completedOn: string;
}

function completedTaskSpecs(today: string, weekStart: string): CompletedSpec[] {
  const windowStart = addCalendarDays(today, -29);
  const preWeekEnd = addCalendarDays(weekStart, -1);
  const preWeekDays = dayDiff(windowStart, preWeekEnd) + 1;
  const weekDays = dayDiff(weekStart, today) + 1;

  const specs: CompletedSpec[] = [];

  // 34 tasks completed before this week: 28×6 + 6×7 = 210 postponements.
  for (let index = 0; index < 34; index += 1) {
    specs.push({
      areaIndex: index < 20 ? 0 : 1,
      priority: null,
      postponedCount: index < 28 ? 6 : 7,
      completedOn: addCalendarDays(windowStart, index % preWeekDays),
    });
  }

  // 16 critical commitments completed this week with zero postponements.
  for (let index = 0; index < 16; index += 1) {
    const globalIndex = 34 + index;
    const areaIndex =
      globalIndex < 42 ? 2 : globalIndex < 46 ? 3 : globalIndex < 49 ? 4 : 5;
    specs.push({
      areaIndex,
      priority: "p1",
      postponedCount: 0,
      completedOn: addCalendarDays(weekStart, index % weekDays),
    });
  }

  return specs;
}

async function upsert(
  admin: ReturnType<typeof adminClient>,
  table: string,
  rows: Record<string, unknown>[],
): Promise<void> {
  const { error } = await admin.from(table).upsert(rows, { onConflict: "id" });
  if (error) throw new Error(`${table} fixture seed failed: ${error.message}`);
}

export async function seedInsightsFixture(): Promise<InsightsFixture> {
  const ownerId = await ensureE2eUser(E2E_INSIGHTS_EMAIL);
  const admin = adminClient();
  const today = saoPauloDate();
  const weekStart = isoWeekStart(today);
  const areaIds = AREAS.map((_, index) => fixtureId(ownerId, "a", index + 1));

  const existingAreas = await admin
    .from("areas")
    .select("id,slug")
    .eq("owner_id", ownerId)
    .in(
      "slug",
      AREAS.map((area) => area.slug),
    );
  if (existingAreas.error) {
    throw new Error(`areas lookup failed: ${existingAreas.error.message}`);
  }
  const areaIdBySlug = new Map(
    ((existingAreas.data ?? []) as { id: string; slug: string }[]).map((row) => [
      row.slug,
      row.id,
    ]),
  );
  const missingAreaRows = AREAS.filter((area) => !areaIdBySlug.has(area.slug)).map(
    (area, index) => ({
      id: areaIds[index] as string,
      owner_id: ownerId,
      slug: area.slug,
      name_pt: area.namePt,
      name_en: area.nameEn,
      sort: index,
    }),
  );
  if (missingAreaRows.length > 0) {
    await upsert(admin, "areas", missingAreaRows);
    for (const row of missingAreaRows) areaIdBySlug.set(row.slug, row.id);
  }
  const resolvedAreaIds = AREAS.map((area) => areaIdBySlug.get(area.slug) as string);

  const taskRows: Array<{
    id: string;
    owner_id: string;
    title: string;
    area_id: string | null;
    status: string;
    priority: string | null;
    postponed_count: number;
    completed_at: string | null;
    energy: string;
    due_on: string | null;
  }> = completedTaskSpecs(today, weekStart).map((spec, index) => ({
    id: fixtureId(ownerId, "b", index + 1),
    owner_id: ownerId,
    title: `Fixture concluída ${index + 1}`,
    area_id: resolvedAreaIds[spec.areaIndex] as string,
    status: "concluida",
    priority: spec.priority,
    postponed_count: spec.postponedCount,
    completed_at: `${spec.completedOn}T15:00:00.000Z`,
    energy: "media",
    due_on: null,
  }));
  for (let index = 0; index < 3; index += 1) {
    taskRows.push({
      id: fixtureId(ownerId, "b", 51 + index),
      owner_id: ownerId,
      title: `Fixture crítica em aberto ${index + 1}`,
      area_id: null,
      status: "pendente",
      priority: "p1",
      postponed_count: 0,
      completed_at: null,
      energy: "media",
      due_on: null,
    });
  }
  await upsert(admin, "tasks", taskRows);

  const ideaRows = IDEA_STATUSES.map((status, index) => ({
    id: fixtureId(ownerId, "c", index + 1),
    owner_id: ownerId,
    title: `Fixture ideia ${index + 1}`,
    kind: "outro",
    status,
    area_id: null,
  }));
  await upsert(admin, "ideas", ideaRows);

  const habitRows = [1, 2, 3, 4].map((index) => ({
    id: fixtureId(ownerId, "d", index),
    owner_id: ownerId,
    name: `Fixture hábito ${index}`,
    cadence: "daily",
    target_per_week: 7,
    active: true,
    sort: index,
    area_id: null,
  }));
  await upsert(admin, "habits", habitRows);

  const logRows = [1, 2, 3].map((index) => ({
    id: fixtureId(ownerId, "e", index),
    owner_id: ownerId,
    habit_id: fixtureId(ownerId, "d", index),
    on_date: today,
    done: true,
  }));
  await upsert(admin, "habit_logs", logRows);

  const snapshotRows = [
    {
      id: fixtureId(ownerId, "f", 1),
      owner_id: ownerId,
      computed_on: today,
      window_days: 30,
      metrics: {
        focus: {
          minutes: FOCUS_SNAPSHOT_MINUTES,
          hours: Math.floor(FOCUS_SNAPSHOT_MINUTES / 60),
          minutesPart: FOCUS_SNAPSHOT_MINUTES % 60,
          from: weekStart,
          to: today,
        },
      },
    },
  ];
  await upsert(admin, "insights_snapshots", snapshotRows);

  // Keep the area weights exported for documentation/tests; the counts above
  // are the ones that produce [20, 14, 8, 4, 3, 1].
  if (AREA_WEIGHTS.reduce((sum, weight) => sum + weight, 0) !== 50) {
    throw new Error("Insights fixture area weights must sum to 50");
  }

  return { ownerId, today, weekStart };
}
