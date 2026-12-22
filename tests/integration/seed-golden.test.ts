import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

type Admin = ReturnType<typeof createAdminClient>;

function createAdminClient(url: string, serviceKey: string, schema: string) {
  return createClient(url, serviceKey, {
    db: { schema },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { computeStreak } from "@/lib/domain/gamification/streak";
import { computeInsights } from "@/lib/domain/insights";
import { planProgress } from "@/lib/domain/plans";
import { weekEvidence } from "@/lib/domain/reviews";
import type { Task } from "@/lib/domain/tasks";
import {
  buildSeedDataset,
  DEMO_OWNER_ID,
  SEED_BASE_CREATED_AT,
  SEED_COUNTS,
  SEED_REVIEW_CREATED_AT,
  SEED_TODAY,
  SEED_WEEK_START,
  type SeedDataset,
} from "@/lib/seed/dataset";
import {
  computeSeedInsights,
  GOLDEN,
  habitsTodayFacts,
  weekCommitmentsFor,
} from "@/lib/seed/golden";
import { parseSupabaseEnv } from "@/shared/server/supabase-config";

/**
 * Live golden test: seeds a fresh owner through the admin client using the
 * same fixture dataset the SQL artifact is generated from, reads every table
 * back, and proves the pure domain recomputes the Stitch numbers from the
 * stored facts (84% · 4,2x · 14h20m · 22% · 68/32 · 3/4 · 75/92/40/60%).
 *
 * Skips when Supabase env is absent, like the other integration suites.
 */
const hasEnv = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
);

const ALL_TABLES = [
  "achievements",
  "ai_messages",
  "audit_log",
  "daily_missions",
  "insights_snapshots",
  "milestones",
  "plans",
  "habit_logs",
  "habits",
  "reviews",
  "tasks",
  "areas",
  "ideas",
  "inbox_items",
  "skills",
  "experiences",
  "mcp_tokens",
  "xp_events",
] as const;

function taskRow(ownerId: string, task: Task) {
  return {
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
    completed_at: task.completedAt?.toISOString() ?? null,
    created_at: task.createdAt.toISOString(),
    updated_at: task.updatedAt.toISOString(),
  };
}

async function seedViaAdmin(admin: Admin, ownerId: string, dataset: SeedDataset) {
  const insert = async (
    table: string,
    rows: Record<string, unknown> | Record<string, unknown>[],
  ) => {
    const result = await admin.from(table).insert(rows);
    if (result.error) {
      throw new Error(`seed ${table} failed: ${result.error.message}`);
    }
  };

  await insert("profiles", {
    id: ownerId,
    display_name: dataset.profile.displayName,
    locale: dataset.profile.locale,
    timezone: dataset.profile.timezone,
    streak_current: dataset.profile.streakCurrent,
    streak_longest: dataset.profile.streakLongest,
    last_active_on: dataset.profile.lastActiveOn,
    created_at: dataset.profile.createdAt.toISOString(),
  });
  await insert(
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
      created_at: SEED_BASE_CREATED_AT,
    })),
  );
  await insert(
    "tasks",
    dataset.tasks.map((task) => taskRow(ownerId, task)),
  );
  await insert(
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
  await insert(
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
  await insert(
    "skills",
    dataset.skills.map((skill) => ({
      id: skill.id,
      owner_id: ownerId,
      name: skill.name,
      level: skill.level,
      description: skill.description,
      evidence: skill.evidence,
      sort: skill.sort,
      created_at: SEED_BASE_CREATED_AT,
    })),
  );
  await insert(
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
      created_at: SEED_BASE_CREATED_AT,
    })),
  );
  await insert(
    "plans",
    dataset.plans.map((plan) => ({
      id: plan.id,
      owner_id: ownerId,
      title: plan.title,
      area_id: plan.areaId,
      horizon: plan.horizon,
      due_on: plan.dueOn,
      status: plan.status,
      created_at: SEED_BASE_CREATED_AT,
    })),
  );
  await insert(
    "milestones",
    dataset.milestones.map((milestone) => ({
      id: milestone.id,
      plan_id: milestone.planId,
      owner_id: ownerId,
      title: milestone.title,
      done: milestone.done,
      done_at: milestone.doneAt?.toISOString() ?? null,
      sort: milestone.sort,
      created_at: SEED_BASE_CREATED_AT,
    })),
  );
  await insert(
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
      created_at: SEED_BASE_CREATED_AT,
    })),
  );
  await insert(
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
  await insert("reviews", {
    id: dataset.review.id,
    owner_id: ownerId,
    week_start: dataset.review.weekStart,
    advances: dataset.review.advances,
    blockers: dataset.review.blockers,
    drops: dataset.review.drops,
    next_week: dataset.review.nextWeek,
    ai_audit: dataset.review.aiAudit,
    status: dataset.review.status,
    completed_at: dataset.review.completedAt?.toISOString() ?? null,
    created_at: SEED_REVIEW_CREATED_AT,
  });
  await insert(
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
  await insert("insights_snapshots", {
    id: dataset.snapshot.id,
    owner_id: ownerId,
    computed_on: dataset.snapshot.computedOn,
    window_days: dataset.snapshot.windowDays,
    metrics: computeSeedInsights(dataset),
    created_at: dataset.snapshot.createdAt.toISOString(),
  });
}

async function cleanup(admin: Admin, ownerId: string) {
  for (const table of ALL_TABLES) {
    await admin.from(table).delete().eq("owner_id", ownerId);
  }
  await admin.from("profiles").delete().eq("id", ownerId);
  await admin.auth.admin.deleteUser(ownerId);
}

type Row = Record<string, unknown>;

async function readRows(admin: Admin, table: string, ownerId: string): Promise<Row[]> {
  const result = await admin.from(table).select("*").eq("owner_id", ownerId);
  if (result.error) {
    throw new Error(`read ${table} failed: ${result.error.message}`);
  }
  return (result.data ?? []) as Row[];
}

/**
 * `seedId` is deterministic and owner-independent (the SQL artifact needs it),
 * so two CI runs inserting the fixture for different owners would collide on
 * primary keys. Scope every fixture id to the run's fresh `ownerId` while
 * keeping rows, relations and golden numbers identical.
 */
function scopeSeedIdsToRun(dataset: SeedDataset): SeedDataset {
  const scopedId = (id: string): string => {
    const hex = createHash("sha1").update(`${dataset.ownerId}:${id}`).digest("hex");
    const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  };

  const idMap = new Map<string, string>();
  const register = (id: string) => {
    if (!idMap.has(id)) idMap.set(id, scopedId(id));
  };
  for (const rows of [
    dataset.areas,
    dataset.tasks,
    dataset.inboxItems,
    dataset.ideas,
    dataset.skills,
    dataset.experiences,
    dataset.plans,
    dataset.milestones,
    dataset.habits,
    dataset.habitLogs,
    dataset.xpEvents,
  ]) {
    for (const row of rows) register(row.id);
  }
  register(dataset.review.id);
  register(dataset.snapshot.id);
  register(dataset.identityId);

  const map = (id: string): string => idMap.get(id) ?? id;
  const mapNullable = (id: string | null): string | null => (id ? map(id) : null);

  return {
    ...dataset,
    identityId: map(dataset.identityId),
    areas: dataset.areas.map((area) => ({ ...area, id: map(area.id) })),
    tasks: dataset.tasks.map((task) => ({
      ...task,
      id: map(task.id),
      areaId: mapNullable(task.areaId),
    })),
    inboxItems: dataset.inboxItems.map((item) => ({
      ...item,
      id: map(item.id),
      areaId: mapNullable(item.areaId),
    })),
    ideas: dataset.ideas.map((idea) => ({
      ...idea,
      id: map(idea.id),
      areaId: mapNullable(idea.areaId),
    })),
    skills: dataset.skills.map((skill) => ({ ...skill, id: map(skill.id) })),
    experiences: dataset.experiences.map((experience) => ({
      ...experience,
      id: map(experience.id),
    })),
    plans: dataset.plans.map((plan) => ({
      ...plan,
      id: map(plan.id),
      areaId: map(plan.areaId),
    })),
    milestones: dataset.milestones.map((milestone) => ({
      ...milestone,
      id: map(milestone.id),
      planId: map(milestone.planId),
    })),
    habits: dataset.habits.map((habit) => ({
      ...habit,
      id: map(habit.id),
      areaId: map(habit.areaId),
    })),
    habitLogs: dataset.habitLogs.map((log) => ({
      ...log,
      id: map(log.id),
      habitId: map(log.habitId),
    })),
    review: { ...dataset.review, id: map(dataset.review.id) },
    xpEvents: dataset.xpEvents.map((event) => ({
      ...event,
      id: map(event.id),
      refId: mapNullable(event.refId),
    })),
    snapshot: { ...dataset.snapshot, id: map(dataset.snapshot.id) },
  };
}

describe.skipIf(!hasEnv)("seed golden numbers (live)", () => {
  let admin: Admin;
  let ownerId: string;
  let dataset: SeedDataset;
  let tables: Record<string, Row[]>;

  beforeAll(async () => {
    const config = parseSupabaseEnv();
    admin = createAdminClient(
      config.NEXT_PUBLIC_SUPABASE_URL,
      config.SUPABASE_SERVICE_ROLE_KEY ?? "",
      config.SUPABASE_DB_SCHEMA,
    );
    const email = `golden-${randomUUID()}@milife.test`;
    const created = await admin.auth.admin.createUser({
      email,
      password: randomUUID(),
      email_confirm: true,
    });
    if (created.error || !created.data.user) {
      throw new Error(`createUser failed: ${created.error?.message ?? "no user"}`);
    }
    ownerId = created.data.user.id;
    dataset = scopeSeedIdsToRun(buildSeedDataset(ownerId));
    await seedViaAdmin(admin, ownerId, dataset);

    const entries = await Promise.all(
      [...ALL_TABLES].map(
        async (table) => [table, await readRows(admin, table, ownerId)] as const,
      ),
    );
    tables = Object.fromEntries(entries);
  }, 60_000);

  afterAll(async () => {
    if (admin && ownerId) {
      await cleanup(admin, ownerId);
    }
  }, 30_000);

  it("stores the Stitch row counts in Postgres", () => {
    const tasks = tables.tasks ?? [];
    const active = tasks.filter((task) => task.status !== "concluida");
    const completed = tasks.filter((task) => task.status === "concluida");

    expect(tables.areas).toHaveLength(SEED_COUNTS.areas);
    expect(active).toHaveLength(SEED_COUNTS.activeTasks);
    expect(completed).toHaveLength(SEED_COUNTS.completedInWindow);
    expect(
      (tables.inbox_items ?? []).filter((item) => item.status === "pending"),
    ).toHaveLength(SEED_COUNTS.inbox);
    expect(tables.ideas).toHaveLength(SEED_COUNTS.ideas);
    expect(
      (tables.ideas ?? []).filter((idea) => idea.status === "incubating"),
    ).toHaveLength(7);
    expect(tables.skills).toHaveLength(SEED_COUNTS.skills);
    expect(tables.experiences).toHaveLength(SEED_COUNTS.experiences);
    expect(tables.plans).toHaveLength(SEED_COUNTS.plans);
    expect(tables.milestones).toHaveLength(30);
    expect(tables.habits).toHaveLength(SEED_COUNTS.habits);
    expect(tables.habit_logs).toHaveLength(GOLDEN.xp.habitLogs);
    expect(tables.xp_events).toHaveLength(GOLDEN.xp.events);
    expect(tables.reviews).toHaveLength(1);
    expect(tables.insights_snapshots).toHaveLength(1);
    expect(
      (tables.skills ?? []).every((skill) => String(skill.evidence).length > 0),
    ).toBe(true);
  });

  it("recomputes 84% · 4,2x · 14h20m · 22% · 68/32 · 3/4 from stored rows", () => {
    const taskFacts = (tables.tasks ?? []).map((task) => ({
      status: task.status as Task["status"],
      priority: task.priority as Task["priority"],
      postponedCount: Number(task.postponed_count),
      completedAt: task.completed_at ? new Date(String(task.completed_at)) : null,
      areaId: (task.area_id as string | null) ?? null,
    }));
    const insights = computeInsights({
      today: SEED_TODAY,
      tasks: taskFacts,
      focusEntries: dataset.focusEntries,
      ideas: (tables.ideas ?? []).map((idea) => ({ status: idea.status as never })),
      weekCommitments: weekCommitmentsFor(
        (tables.tasks ?? []).map((task) => ({
          priority: (task.priority as string | null) ?? null,
          status: String(task.status),
          postponedCount: Number(task.postponed_count),
          completedAt: task.completed_at ? new Date(String(task.completed_at)) : null,
        })),
        SEED_TODAY,
      ),
      habits: habitsTodayFacts(
        (tables.habits ?? []).map((habit) => ({
          id: String(habit.id),
          active: Boolean(habit.active),
        })),
        (tables.habit_logs ?? []).map((log) => ({
          habitId: String(log.habit_id),
          onDate: String(log.on_date),
          done: Boolean(log.done),
        })),
        SEED_TODAY,
      ),
    });

    expect(insights.labels).toEqual({
      procrastination: "4,2x",
      focus: "14h20m",
      ideaConversion: "22%",
      balance: "68/32",
      consistency: "84%",
      habits: "3/4",
    });
    expect(insights.procrastination).toMatchObject({
      completed: 25,
      postponements: 105,
      ratio: 4.2,
    });
    expect(insights.focus).toMatchObject({
      minutes: 860,
      hours: 14,
      minutesPart: 20,
      from: SEED_WEEK_START,
      to: SEED_TODAY,
    });
    expect(insights.ideaConversion).toMatchObject({ total: 9, converted: 2, rate: 22 });
    expect(insights.balance).toMatchObject({
      total: 25,
      topPercent: 68,
      restPercent: 32,
    });
    expect(insights.consistency).toMatchObject({
      commitments: 19,
      delivered: 16,
      percent: 84,
    });
    expect(insights.habits).toEqual({ done: 3, total: 4, percent: 75, allDone: false });

    const slugById = new Map(
      (tables.areas ?? []).map((area) => [String(area.id), String(area.slug)]),
    );
    expect(insights.balance.top.map((share) => slugById.get(share.areaId))).toEqual(
      GOLDEN.insights.balanceTopAreaSlugs,
    );
  });

  it("reads plan progress and week-51 evidence back through the domain", () => {
    const percentByPlanTitle = Object.fromEntries(
      (tables.plans ?? []).map((plan) => [
        String(plan.title),
        planProgress(
          (tables.milestones ?? []).filter(
            (milestone) => String(milestone.plan_id) === String(plan.id),
          ) as never,
        ).percent,
      ]),
    );
    expect(percentByPlanTitle).toEqual(GOLDEN.planPercent);

    const review = (tables.reviews ?? [])[0];
    expect(review?.week_start).toBe(SEED_WEEK_START);
    expect(review?.status).toBe("draft");
    const evidence = weekEvidence(
      (tables.tasks ?? []).map((task) => ({
        title: String(task.title),
        areaId: (task.area_id as string | null) ?? null,
        status: task.status as Task["status"],
        completedAt: task.completed_at ? new Date(String(task.completed_at)) : null,
      })),
      String(review?.week_start),
    );
    expect(evidence.count).toBe(GOLDEN.review.deliveries);
  });

  it("keeps streak and cached snapshot coherent with stored XP events", async () => {
    const xpRows = tables.xp_events ?? [];
    const streak = computeStreak(
      xpRows.map((event) => ({
        kind: event.kind as never,
        onDate: String(event.on_date),
      })),
      SEED_TODAY,
    );
    expect(streak.current).toBe(GOLDEN.streak.current);
    expect(streak.longest).toBe(GOLDEN.streak.longest);
    expect(new Set(xpRows.map((event) => event.on_date)).size).toBe(
      GOLDEN.xp.daysWithEvents,
    );

    const profile = (await admin
      .from("profiles")
      .select("streak_current, streak_longest")
      .eq("id", ownerId)
      .single()) as { data: { streak_current: number; streak_longest: number } | null };
    expect(profile.data?.streak_current).toBe(streak.current);
    expect(profile.data?.streak_longest).toBe(streak.longest);

    const snapshot = (tables.insights_snapshots ?? [])[0];
    if (!snapshot) throw new Error("missing insights_snapshots row");
    expect(snapshot.computed_on).toBe(SEED_TODAY);
    expect(snapshot.window_days).toBe(30);
    const snapshotMetrics = snapshot.metrics as {
      labels: unknown;
      procrastination: unknown;
    };
    expect(snapshotMetrics.labels).toEqual(computeSeedInsights(dataset).labels);
    expect(snapshotMetrics.procrastination).toEqual({
      completed: 25,
      postponements: 105,
      ratio: 4.2,
    });
  });

  it("keeps the local demo owner seeded by supabase/seed.sql when present", async () => {
    const profile = await admin
      .from("profiles")
      .select("id")
      .eq("id", DEMO_OWNER_ID)
      .maybeSingle();
    if (!profile.data) return;
    const snapshot = await admin
      .from("insights_snapshots")
      .select("metrics, computed_on")
      .eq("owner_id", DEMO_OWNER_ID)
      .single();
    expect(snapshot.error).toBeNull();
    if (!snapshot.data) throw new Error("demo insights_snapshots row missing");
    expect(snapshot.data.computed_on).toBe(SEED_TODAY);
    expect((snapshot.data.metrics as { labels: unknown }).labels).toEqual({
      procrastination: "4,2x",
      focus: "14h20m",
      ideaConversion: "22%",
      balance: "68/32",
      consistency: "84%",
      habits: "3/4",
    });
    const areas = await admin.from("areas").select("id").eq("owner_id", DEMO_OWNER_ID);
    expect(areas.data).toHaveLength(6);
    const active = await admin
      .from("tasks")
      .select("id")
      .eq("owner_id", DEMO_OWNER_ID)
      .neq("status", "concluida");
    expect(active.data).toHaveLength(14);
  });
});
